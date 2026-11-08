import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { getProjectRole } from "@/lib/scope";
import { dongSpSql, tienHangDonSql } from "@/lib/tien-hang-don";
import { chiaKhach, dienMauTin, type TrangThaiCd } from "@/lib/chien-dich-resale-thuan";

// ════════════════════════════════════════════════════════════════════════════
// CHIẾN DỊCH RESALE (08/10/2026, migration 0076 — chủ: "Hãy làm cho tôi trong CRM, chiến
// dịch Resale" sau khi hỏi cách nhắn tin cho khách cũ để bán lại).
//
// · "Khách" = một SĐT (9 số cuối) trong job — gộp mọi hồ sơ cùng số. Chọn theo đơn GIAO
//   THÀNH CÔNG gần nhất (số ngày từ lần mua cuối), sản phẩm từng mua, số đơn, tổng mua.
//   Tự loại: khách sỉ, khách đã ẩn, khách TỪ CHỐI nhận tin (khach_tu_choi_tin), khách đang có
//   đơn mới (chưa huỷ/hoàn) trong khoảng "mua cách đây ít nhất", tuỳ chọn khách đang ở chiến
//   dịch khác còn chạy.
// · Không gửi hàng loạt tự động: đo 08/10 HCMAB 3.919 khách đã mua từng nhắn page nhưng chỉ
//   2 người còn trong cửa sổ 24h Facebook; job chưa nối Zalo OA/ZNS. Sale liên hệ từng khách
//   (Zalo mở sẵn tin / gọi / nhắn page khi còn 24h) và ghi kết quả.
// · "Đã mua lại" tính SỐNG: đơn chưa huỷ/hoàn (hoặc đơn tái mua ghi tay) của cùng SĐT từ ngày
//   bắt đầu chiến dịch.
// ════════════════════════════════════════════════════════════════════════════

export type LocChienDich = {
  /** Mua lần cuối cách đây ít nhất / nhiều nhất (ngày). */
  soNgayTu: number;
  soNgayDen: number;
  /** Từng mua sản phẩm có chứa chữ này (tên SP). */
  sanPham?: string;
  soDonTu?: number;
  tongMuaTu?: number;
  /** Bỏ khách đang nằm trong chiến dịch khác còn chạy. */
  boQuaDangTrongCd?: boolean;
  gioiHan: number;
};

export type KhachChon = {
  leadId: number;
  sdt9: string;
  ten: string;
  phone: string;
  sanPham: string | null;
  muaCuoi: string | null;
  soDon: number;
  tongMua: number;
  dangCham: number | null;
};

const SDT9 = (cot: string) => sql.raw(`right(regexp_replace(coalesce(${cot}, ''), '[^0-9]', '', 'g'), 9)`);
const so = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function chuanLoc(l: Partial<LocChienDich>): LocChienDich {
  const tu = Math.max(0, Math.min(3650, Math.floor(so(l.soNgayTu))));
  const den = Math.max(tu, Math.min(3650, Math.floor(so(l.soNgayDen) || 3650)));
  return {
    soNgayTu: tu,
    soNgayDen: den,
    sanPham: (l.sanPham ?? "").trim().slice(0, 80) || undefined,
    soDonTu: Math.max(0, Math.floor(so(l.soDonTu))) || undefined,
    tongMuaTu: Math.max(0, Math.floor(so(l.tongMuaTu))) || undefined,
    boQuaDangTrongCd: l.boQuaDangTrongCd !== false,
    gioiHan: Math.max(1, Math.min(2000, Math.floor(so(l.gioiHan) || 300))),
  };
}

/** Quản lý job (admin hệ thống / quản trị job / QL) — tạo, chia, đóng chiến dịch. */
export async function laQuanLyJob(user: Pick<User, "id" | "role">, projectId: number): Promise<boolean> {
  const vt = await getProjectRole(user, projectId);
  return vt === "admin" || vt === "project_admin" || vt === "ql";
}

/** Tìm khách theo bộ lọc. Trả kèm tổng số khớp (trước giới hạn). */
export async function timKhach(projectId: number, locVao: Partial<LocChienDich>): Promise<{ tong: number; ds: KhachChon[] }> {
  const loc = chuanLoc(locVao);
  const mau = loc.sanPham ? `%${loc.sanPham.replace(/[%_\\]/g, "")}%` : null;
  const r = await db.execute<{
    lead_id: number;
    sdt9: string;
    ten: string;
    phone: string;
    sp_cuoi: string | null;
    mua_cuoi: string | null;
    so_don: number;
    tong: string;
    dang_cham: number | null;
    tong_khop: number;
  }>(sql`
    with don as (
      select l.id as lead_id, ${SDT9("l.phone")} as sdt9, s.status::text as st,
             coalesce(s.shipped_at, s.created_at) as luc, s.created_at,
             ${tienHangDonSql("s")} as tien,
             (select string_agg(distinct coalesce(nullif(btrim(p->>'name'), ''), nullif(btrim(p->>'productName'), '')), ', ')
                from jsonb_array_elements(${dongSpSql("s")}) p) as sp
      from shipping_orders s
      join leads l on l.id = s.lead_id
      where l.project_id = ${projectId} and s.is_mock = false and l.wholesale = false and l.an_luc is null and l.gop_vao is null
    ),
    kh as (
      select sdt9,
             max(luc) filter (where st = 'da_giao') as mua_cuoi,
             count(*) filter (where st = 'da_giao')::int as so_don,
             coalesce(sum(tien) filter (where st = 'da_giao'), 0) as tong,
             max(created_at) filter (where st not in ('huy', 'tra_hang')) as don_gan_nhat,
             (array_agg(lead_id order by luc desc) filter (where st = 'da_giao'))[1] as lead_id,
             (array_agg(sp order by luc desc) filter (where st = 'da_giao'))[1] as sp_cuoi,
             ${mau ? sql`bool_or(st = 'da_giao' and sp ilike ${mau})` : sql`true`} as co_sp
      from don where length(sdt9) = 9
      group by sdt9
    ),
    khop as (
      select kh.*, l.name as ten, l.phone, coalesce(l.resale_user_id, l.assigned_to) as dang_cham
      from kh join leads l on l.id = kh.lead_id
      where kh.so_don > 0 and kh.co_sp
        and kh.mua_cuoi <= now() - make_interval(days => ${loc.soNgayTu}::int)
        and kh.mua_cuoi >= now() - make_interval(days => ${loc.soNgayDen}::int)
        and kh.don_gan_nhat <= now() - make_interval(days => ${loc.soNgayTu}::int)
        and kh.so_don >= ${loc.soDonTu ?? 0}
        and kh.tong >= ${loc.tongMuaTu ?? 0}
        and l.wholesale = false and l.an_luc is null and l.gop_vao is null and l.kho_loai_luc is null
        and not exists (select 1 from khach_tu_choi_tin t where t.project_id = ${projectId} and t.sdt9 = kh.sdt9)
        ${
          loc.boQuaDangTrongCd
            ? sql`and not exists (select 1 from resale_chien_dich_khach k join resale_chien_dich c on c.id = k.chien_dich_id
                    where c.project_id = ${projectId} and c.trang_thai = 'dang_chay' and k.sdt9 = kh.sdt9)`
            : sql``
        }
    )
    select *, (count(*) over ())::int as tong_khop from khop
    order by mua_cuoi desc
    limit ${loc.gioiHan}`);
  return {
    tong: so(r.rows[0]?.tong_khop),
    ds: r.rows.map((x) => ({
      leadId: Number(x.lead_id),
      sdt9: x.sdt9,
      ten: x.ten,
      phone: x.phone,
      sanPham: x.sp_cuoi ? x.sp_cuoi.slice(0, 80) : null,
      muaCuoi: x.mua_cuoi ? new Date(x.mua_cuoi).toISOString() : null,
      soDon: so(x.so_don),
      tongMua: so(x.tong),
      dangCham: x.dang_cham == null ? null : Number(x.dang_cham),
    })),
  };
}

const soNgayTu = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)) : null);

export async function taoChienDich(input: {
  projectId: number;
  ten: string;
  mauTin: string;
  loc: Partial<LocChienDich>;
  nguoi: number[];
  taoBoi: number;
}): Promise<{ id: number; soKhach: number }> {
  const loc = chuanLoc(input.loc);
  const { ds } = await timKhach(input.projectId, loc);
  const chia = chiaKhach(ds.map((k) => ({ leadId: k.leadId, dangCham: k.dangCham })), input.nguoi);
  return db.transaction(async (tx) => {
    const [cd] = (
      await tx.execute<{ id: number }>(sql`
        insert into resale_chien_dich (project_id, ten, mau_tin, loc, tao_boi)
        values (${input.projectId}, ${input.ten}, ${input.mauTin}, ${JSON.stringify({ ...loc, nguoi: input.nguoi })}::jsonb, ${input.taoBoi})
        returning id`)
    ).rows;
    for (let i = 0; i < ds.length; i += 200) {
      const lo = ds.slice(i, i + 200);
      await tx.execute(sql`
        insert into resale_chien_dich_khach (chien_dich_id, lead_id, sdt9, ten, phone, san_pham, mua_cuoi, so_don, tong_mua, noi_dung, phu_trach)
        values ${sql.join(
          lo.map(
            (k) => sql`(${cd.id}, ${k.leadId}, ${k.sdt9}, ${k.ten}, ${k.phone}, ${k.sanPham}, ${k.muaCuoi}::timestamptz, ${k.soDon}, ${Math.round(k.tongMua)},
                        ${dienMauTin(input.mauTin, { ten: k.ten, sanPham: k.sanPham, soNgay: soNgayTu(k.muaCuoi) })}, ${chia.get(k.leadId) ?? null})`,
          ),
          sql`, `,
        )}
        on conflict do nothing`);
    }
    return { id: Number(cd.id), soKhach: ds.length };
  });
}

export type TongChienDich = {
  soKhach: number;
  daLienHe: number;
  traLoi: number;
  tuChoi: number;
  daMua: number;
  doanhThu: number;
};

/** Khách đã MUA LẠI từ ngày bắt đầu: đơn chưa huỷ/hoàn hoặc đơn tái mua ghi tay, cùng SĐT trong job. */
const MUA_LAI = sql`
  mua as (
    select k.id,
           count(distinct s.id) as so_don,
           coalesce(sum(${tienHangDonSql("s")}), 0) as tien
    from k
    join leads o on o.project_id = k.project_id and ${SDT9("o.phone")} = k.sdt9
    join shipping_orders s on s.lead_id = o.id and s.is_mock = false
      and s.status::text not in ('huy', 'tra_hang') and s.created_at >= k.bat_dau
    group by k.id
  ),
  tm as (
    select k.id, count(distinct r.id) as so_don, coalesce(sum(r.value), 0) as tien
    from k
    join leads o on o.project_id = k.project_id and ${SDT9("o.phone")} = k.sdt9
    join resale_orders r on r.lead_id = o.id and r.closed_at >= k.bat_dau
    group by k.id
  )`;

export type DongChienDich = {
  id: number;
  ten: string;
  trangThai: string;
  batDau: string;
  taoBoi: string | null;
  tong: TongChienDich;
};

export async function dsChienDich(projectId: number, user: Pick<User, "id" | "role">): Promise<DongChienDich[]> {
  const ql = await laQuanLyJob(user, projectId);
  const r = await db.execute<{
    id: number;
    ten: string;
    trang_thai: string;
    bat_dau: string;
    tao_boi: string | null;
    so_khach: number;
    da_lien_he: number;
    tra_loi: number;
    tu_choi: number;
    da_mua: number;
    doanh_thu: string;
  }>(sql`
    with k as (
      select k.*, c.project_id, c.bat_dau
      from resale_chien_dich_khach k join resale_chien_dich c on c.id = k.chien_dich_id
      where c.project_id = ${projectId} ${ql ? sql`` : sql`and k.phu_trach = ${user.id}`}
    ),
    ${MUA_LAI}
    select c.id, c.ten, c.trang_thai, c.bat_dau, u.display_name as tao_boi,
           count(k.id)::int as so_khach,
           (count(k.id) filter (where k.trang_thai <> 'chua_lien_he'))::int as da_lien_he,
           (count(k.id) filter (where k.trang_thai = 'tra_loi'))::int as tra_loi,
           (count(k.id) filter (where k.trang_thai = 'tu_choi'))::int as tu_choi,
           (count(k.id) filter (where coalesce(mua.so_don, 0) + coalesce(tm.so_don, 0) > 0))::int as da_mua,
           coalesce(sum(coalesce(mua.tien, 0) + coalesce(tm.tien, 0)), 0) as doanh_thu
    from resale_chien_dich c
    join k on k.chien_dich_id = c.id
    left join mua on mua.id = k.id
    left join tm on tm.id = k.id
    left join users u on u.id = c.tao_boi
    group by c.id, u.display_name
    order by c.created_at desc
    limit 100`);
  return r.rows.map((x) => ({
    id: Number(x.id),
    ten: x.ten,
    trangThai: x.trang_thai,
    batDau: new Date(x.bat_dau).toISOString(),
    taoBoi: x.tao_boi,
    tong: {
      soKhach: so(x.so_khach),
      daLienHe: so(x.da_lien_he),
      traLoi: so(x.tra_loi),
      tuChoi: so(x.tu_choi),
      daMua: so(x.da_mua),
      doanhThu: so(x.doanh_thu),
    },
  }));
}

export type KhachTrongCd = {
  id: number;
  leadId: number;
  ten: string;
  phone: string;
  sanPham: string | null;
  muaCuoi: string | null;
  soDon: number;
  tongMua: number;
  noiDung: string;
  phuTrach: number | null;
  phuTrachTen: string | null;
  trangThai: TrangThaiCd;
  kenh: string | null;
  lienHeLuc: string | null;
  ghiChu: string | null;
  muaLai: { soDon: number; tien: number };
  /** Hội thoại page mới nhất của khách + còn trong cửa sổ 24h không. */
  hoiThoaiId: number | null;
  trong24h: boolean;
};

export type ChiTietChienDich = {
  id: number;
  projectId: number;
  ten: string;
  mauTin: string;
  trangThai: string;
  batDau: string;
  loc: Record<string, unknown>;
  laQuanLy: boolean;
  khach: KhachTrongCd[];
};

export async function chiTietChienDich(id: number, user: Pick<User, "id" | "role">): Promise<ChiTietChienDich | null> {
  const c = (
    await db.execute<{ id: number; project_id: number; ten: string; mau_tin: string; trang_thai: string; bat_dau: string; loc: Record<string, unknown> }>(
      sql`select id, project_id, ten, mau_tin, trang_thai, bat_dau, loc from resale_chien_dich where id = ${id}`,
    )
  ).rows[0];
  if (!c) return null;
  const vt = await getProjectRole(user, Number(c.project_id));
  if (!vt) return null;
  const ql = vt === "admin" || vt === "project_admin" || vt === "ql";
  const r = await db.execute<{
    id: number;
    lead_id: number;
    ten: string;
    phone: string;
    san_pham: string | null;
    mua_cuoi: string | null;
    so_don: number;
    tong_mua: string;
    noi_dung: string;
    phu_trach: number | null;
    phu_trach_ten: string | null;
    trang_thai: TrangThaiCd;
    kenh: string | null;
    lien_he_luc: string | null;
    ghi_chu: string | null;
    mua_so: number | null;
    mua_tien: string | null;
    tm_so: number | null;
    tm_tien: string | null;
    ht_id: number | null;
    ht_24h: boolean | null;
  }>(sql`
    with k as (
      select k.*, c.project_id, c.bat_dau
      from resale_chien_dich_khach k join resale_chien_dich c on c.id = k.chien_dich_id
      where c.id = ${id} ${ql ? sql`` : sql`and k.phu_trach = ${user.id}`}
    ),
    ${MUA_LAI},
    ht as (
      select distinct on (k.id) k.id, cv.id as ht_id,
             (cv.tin_cuoi_tu_khach and cv.tin_cuoi_at > now() - interval '23 hours') as ht_24h
      from k
      join leads o on o.project_id = k.project_id and ${SDT9("o.phone")} = k.sdt9
      join conversations cv on cv.lead_id = o.id and cv.project_id = k.project_id
      order by k.id, cv.tin_cuoi_at desc nulls last
    )
    select k.id, k.lead_id, k.ten, k.phone, k.san_pham, k.mua_cuoi, k.so_don, k.tong_mua, k.noi_dung,
           k.phu_trach, u.display_name as phu_trach_ten, k.trang_thai, k.kenh, k.lien_he_luc, k.ghi_chu,
           mua.so_don as mua_so, mua.tien as mua_tien, tm.so_don as tm_so, tm.tien as tm_tien,
           ht.ht_id, ht.ht_24h
    from k
    left join users u on u.id = k.phu_trach
    left join mua on mua.id = k.id
    left join tm on tm.id = k.id
    left join ht on ht.id = k.id
    order by (k.trang_thai = 'chua_lien_he') desc, k.mua_cuoi desc nulls last`);
  return {
    id: Number(c.id),
    projectId: Number(c.project_id),
    ten: c.ten,
    mauTin: c.mau_tin,
    trangThai: c.trang_thai,
    batDau: new Date(c.bat_dau).toISOString(),
    loc: c.loc ?? {},
    laQuanLy: ql,
    khach: r.rows.map((x) => ({
      id: Number(x.id),
      leadId: Number(x.lead_id),
      ten: x.ten,
      phone: x.phone,
      sanPham: x.san_pham,
      muaCuoi: x.mua_cuoi ? new Date(x.mua_cuoi).toISOString() : null,
      soDon: so(x.so_don),
      tongMua: so(x.tong_mua),
      noiDung: x.noi_dung,
      phuTrach: x.phu_trach == null ? null : Number(x.phu_trach),
      phuTrachTen: x.phu_trach_ten,
      trangThai: x.trang_thai,
      kenh: x.kenh,
      lienHeLuc: x.lien_he_luc ? new Date(x.lien_he_luc).toISOString() : null,
      ghiChu: x.ghi_chu,
      muaLai: { soDon: so(x.mua_so) + so(x.tm_so), tien: so(x.mua_tien) + so(x.tm_tien) },
      hoiThoaiId: x.ht_id == null ? null : Number(x.ht_id),
      trong24h: Boolean(x.ht_24h),
    })),
  };
}

/** Dòng khách + quyền thao tác (người phụ trách dòng hoặc quản lý job). */
export async function docDongKhach(dongId: number, user: Pick<User, "id" | "role">) {
  const d = (
    await db.execute<{
      id: number;
      chien_dich_id: number;
      lead_id: number;
      sdt9: string;
      phu_trach: number | null;
      project_id: number;
      ten_cd: string;
      trang_thai_cd: string;
    }>(sql`
      select k.id, k.chien_dich_id, k.lead_id, k.sdt9, k.phu_trach, c.project_id, c.ten as ten_cd, c.trang_thai as trang_thai_cd
      from resale_chien_dich_khach k join resale_chien_dich c on c.id = k.chien_dich_id
      where k.id = ${dongId}`)
  ).rows[0];
  if (!d) return null;
  const ql = await laQuanLyJob(user, Number(d.project_id));
  if (!ql && Number(d.phu_trach) !== user.id) return null;
  return { ...d, laQuanLy: ql };
}
