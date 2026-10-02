import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import type { Ky } from "@/lib/ky-loc";
import { donTinhDoanhThuSql, tienHangDonSql } from "@/lib/tien-hang-don";

// ════════════════════════════════════════════════════════════════════════════
// HỒ SƠ SALE (02/10/2026 — chủ: "tab Sale: mỗi tài khoản sale có 1 profile riêng: doanh
// thu (lọc ngày/tháng/năm), chi tiết các hoạt động làm việc trong ngày; CSKH và resale xem
// được 1 ngày chăm được bao nhiêu data, hiệu quả chăm sóc"). Chỉ admin / QL.
//
// Hoạt động = `lead_activities` NGƯỜI ghi (cùng nguồn trang Nhật ký làm việc,
// lib/nhat-ky-lam-viec.ts). "Chăm 1 data" = khách có gọi / ghi chú / chăm sóc / lên đơn /
// tái mua của người đó, hoặc người đó đánh dấu xong 1 việc chăm (care_tasks).
// ════════════════════════════════════════════════════════════════════════════

export const VAI_TRO_BAN = ["sale", "resale", "cskh", "sale_page"] as const;
export const NHAN_VAI_TRO: Record<string, string> = {
  sale: "Telesale",
  resale: "CSKH (Resale)",
  cskh: "CSKH page",
  sale_page: "Sale page",
};
export const laNhomCham = (role: string) => role === "resale" || role === "cskh";

const LOAI_CHAM = sql.raw(`('goi', 'note', 'cham_soc', 'tai_mua', 'len_don')`);
/** Dòng hệ thống viết hộ người — không tính là việc của nhân viên (như Nhật ký làm việc). */
const KHONG_HE_THONG = sql.raw(
  `not (a.type = 'note' and coalesce(a.content, '') ~ '^(Giá trị thật khi chốt|Webhook trùng|Khách cũ —|Tạo từ)')`,
);

export type NhanVienBan = { id: number; ten: string; username: string; role: string; active: boolean };

/** Tài khoản đội bán thuộc job (kể cả đã khoá — để xem lại hồ sơ cũ). */
export async function dsNhanVienBan(projectId: number): Promise<NhanVienBan[]> {
  const r = await db.execute<{ id: number; display_name: string; username: string; role: string; active: boolean }>(sql`
    select u.id, u.display_name, u.username, u.role::text as role, u.active
    from users u join project_members pm on pm.user_id = u.id and pm.project_id = ${projectId}
    where u.role::text in ('sale', 'resale', 'cskh', 'sale_page')
    order by u.active desc, u.role, u.display_name`);
  return r.rows.map((x) => ({ id: Number(x.id), ten: x.display_name, username: x.username, role: x.role, active: x.active }));
}

export type HoatDongTong = {
  userId: number;
  soViec: number;
  soKhach: number;
  goi: number;
  ghiChu: number;
  trangThai: number;
  lenDon: number;
  taiMua: number;
};

/** Tổng hoạt động mỗi người trong khoảng — một truy vấn cho cả danh sách. */
export async function tongHoatDong(projectId: number, tu: Date, den: Date): Promise<Map<number, HoatDongTong>> {
  const r = await db.execute<{
    user_id: number;
    so_viec: number;
    so_khach: number;
    goi: number;
    ghi_chu: number;
    trang_thai: number;
    len_don: number;
    tai_mua: number;
  }>(sql`
    select a.user_id, count(*)::int as so_viec, count(distinct a.lead_id)::int as so_khach,
           count(*) filter (where a.type = 'goi')::int as goi,
           count(*) filter (where a.type in ('note', 'cham_soc'))::int as ghi_chu,
           count(*) filter (where a.type = 'doi_trang_thai')::int as trang_thai,
           count(*) filter (where a.type = 'len_don')::int as len_don,
           count(*) filter (where a.type = 'tai_mua')::int as tai_mua
    from lead_activities a join leads l on l.id = a.lead_id
    where l.project_id = ${projectId} and a.user_id is not null
      and a.created_at >= ${tu} and a.created_at <= ${den}
      and a.type in ('goi', 'note', 'cham_soc', 'doi_trang_thai', 'len_don', 'tai_mua')
      and ${KHONG_HE_THONG}
    group by a.user_id`);
  return new Map(
    r.rows.map((x) => [
      Number(x.user_id),
      {
        userId: Number(x.user_id),
        soViec: Number(x.so_viec),
        soKhach: Number(x.so_khach),
        goi: Number(x.goi),
        ghiChu: Number(x.ghi_chu),
        trangThai: Number(x.trang_thai),
        lenDon: Number(x.len_don),
        taiMua: Number(x.tai_mua),
      },
    ]),
  );
}

export type DongNgay = {
  ngay: string; // YYYY-MM-DD
  dataCham: number;
  goi: number;
  ghiChu: number;
  viecXong: number;
  soDon: number;
  doanhThu: number;
};

const ngayVn = (col: string) => sql.raw(`to_char(${col} at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`);

/**
 * THEO NGÀY trong kỳ: số data chăm (khách khác nhau), gọi, ghi chú, việc chăm xong, đơn +
 * doanh thu của người đó. `dk` = điều kiện đơn của người (dkDonCuaNguoi, alias `s`).
 */
export async function theoNgay(
  projectId: number,
  userId: number,
  ky: Pick<Ky, "from" | "to">,
  user: Pick<User, "role">,
  dk: SQL,
): Promise<DongNgay[]> {
  const [hd, don] = await Promise.all([
    db.execute<{ ngay: string; data_cham: number; goi: number; ghi_chu: number; viec_xong: number }>(sql`
      with cham as (
        select ${ngayVn("a.created_at")} as ngay, a.lead_id, a.type::text as type, false as xong
        from lead_activities a join leads l on l.id = a.lead_id
        where l.project_id = ${projectId} and a.user_id = ${userId} and a.type in ${LOAI_CHAM}
          and a.created_at >= ${ky.from} and a.created_at <= ${ky.to} and ${KHONG_HE_THONG}
        union all
        select ${ngayVn("t.done_at")}, t.lead_id, 'viec' as type, true
        from care_tasks t
        where t.project_id = ${projectId} and t.done_by = ${userId} and t.status = 'xong'
          and t.done_at >= ${ky.from} and t.done_at <= ${ky.to}
      )
      select ngay, count(distinct lead_id)::int as data_cham,
             count(*) filter (where type = 'goi')::int as goi,
             count(*) filter (where type in ('note', 'cham_soc'))::int as ghi_chu,
             count(*) filter (where xong)::int as viec_xong
      from cham group by ngay`),
    db.execute<{ ngay: string; so_don: number; doanh_thu: string | null }>(sql`
      select ${ngayVn("s.created_at")} as ngay, count(*)::int as so_don, sum(${tienHangDonSql("s")})::bigint as doanh_thu
      from shipping_orders s
      where ${donTinhDoanhThuSql("s", projectId, ky.from, ky.to, user)} and ${dk}
      group by 1`),
  ]);
  const theo = new Map<string, DongNgay>();
  const lay = (ngay: string) => {
    let d = theo.get(ngay);
    if (!d) {
      d = { ngay, dataCham: 0, goi: 0, ghiChu: 0, viecXong: 0, soDon: 0, doanhThu: 0 };
      theo.set(ngay, d);
    }
    return d;
  };
  for (const x of hd.rows) Object.assign(lay(x.ngay), { dataCham: Number(x.data_cham), goi: Number(x.goi), ghiChu: Number(x.ghi_chu), viecXong: Number(x.viec_xong) });
  for (const x of don.rows) Object.assign(lay(x.ngay), { soDon: Number(x.so_don), doanhThu: Number(x.doanh_thu ?? 0) });
  return [...theo.values()].sort((a, b) => b.ngay.localeCompare(a.ngay));
}

export type HieuQuaCham = {
  /** Khách khác nhau được chăm trong kỳ. */
  khachCham: number;
  /** Trong số đó, khách có đơn thành công của người này trong kỳ, lên SAU lần chăm đầu. */
  khachRaDon: number;
  doanhThuTuCham: number;
  /** Việc chăm (D3…D60) của khách người này giữ, đến hạn trong kỳ. */
  viecDenHan: number;
  viecXong: number;
  viecXongDungHan: number;
};

export async function hieuQuaCham(
  projectId: number,
  userId: number,
  ky: Pick<Ky, "from" | "to">,
  user: Pick<User, "role">,
  dk: SQL,
): Promise<HieuQuaCham> {
  const [a, b] = await Promise.all([
    db.execute<{ khach: number; ra_don: number; tien: string | null }>(sql`
      with cham as (
        select a.lead_id, min(a.created_at) as dau
        from lead_activities a join leads l on l.id = a.lead_id
        where l.project_id = ${projectId} and a.user_id = ${userId} and a.type in ('goi', 'note', 'cham_soc')
          and a.created_at >= ${ky.from} and a.created_at <= ${ky.to} and ${KHONG_HE_THONG}
        group by a.lead_id
      ),
      don as (
        select c.lead_id, sum(${tienHangDonSql("s")}) as tien
        from cham c join shipping_orders s on s.lead_id = c.lead_id and s.created_at >= c.dau
        where ${donTinhDoanhThuSql("s", projectId, ky.from, ky.to, user)} and ${dk}
        group by c.lead_id
      )
      select (select count(*) from cham)::int as khach, (select count(*) from don)::int as ra_don,
             (select sum(tien) from don)::bigint as tien`),
    db.execute<{ den_han: number; xong: number; dung_han: number }>(sql`
      select count(*)::int as den_han,
             count(*) filter (where t.status = 'xong')::int as xong,
             count(*) filter (where t.status = 'xong' and t.done_at < t.due_at + interval '1 day')::int as dung_han
      from care_tasks t join leads l on l.id = t.lead_id
      where t.project_id = ${projectId} and l.resale_user_id = ${userId}
        and t.due_at >= ${ky.from} and t.due_at <= ${ky.to}`),
  ]);
  return {
    khachCham: Number(a.rows[0]?.khach ?? 0),
    khachRaDon: Number(a.rows[0]?.ra_don ?? 0),
    doanhThuTuCham: Number(a.rows[0]?.tien ?? 0),
    viecDenHan: Number(b.rows[0]?.den_han ?? 0),
    viecXong: Number(b.rows[0]?.xong ?? 0),
    viecXongDungHan: Number(b.rows[0]?.dung_han ?? 0),
  };
}
