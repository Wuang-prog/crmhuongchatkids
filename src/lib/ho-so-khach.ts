import "server-only";
import { sql, type SQL } from "drizzle-orm";
import type { User } from "@/db/schema";
import { dieuKienDonXemDuoc, dieuKienTaiMuaXemDuoc, xemToanBoDon } from "@/lib/pham-vi-don";
import { db } from "@/db";
import { tinhHangKhach, type HangKhach, type KetQuaHang } from "@/lib/hang-khach";

// ════════════════════════════════════════════════════════════════════════════
// HỒ SƠ MUA HÀNG THEO KHÁCH + HẠNG KHÁCH (18/09/2026).
//
// Chủ: "match thông tin khách lại với nhau — SĐT, số đơn, số tiền, Facebook… để đánh giá
// chất lượng khách". Dữ liệu vốn đã có ở shipping_orders / resale_orders / conversations,
// chỉ là mỗi màn tự gom một kiểu. File này là NGUỒN DUY NHẤT cho "khách này mua bao
// nhiêu" — trang chi tiết, card danh sách, cron cache hạng đều đi qua đây.
//
// Nguồn sự thật = ĐƠN NHANH (shipping_orders). Chỉ đếm đơn `da_giao` là "đã mua"; đơn
// đang đi chưa tính; `huy`/`tra_hang` là đơn hỏng. Khách chốt mà chưa có đơn Nhanh nào
// (lead nạp từ Sheet cũ, chốt tay) → tính 1 đơn với giá trị thực chốt, để khỏi bị coi là
// "chưa mua". Đơn tái mua ghi tay (resale_orders) KHÔNG cộng vào hạng — luồng chuẩn là
// ghi xong lên đơn Nhanh, cộng cả hai là đếm đôi; chỉ hiện riêng để tham khảo.
//
// Hồ sơ TÁCH THEO JOB (chủ chốt 18/09): 1 lead = 1 khách trong job đó.
// ════════════════════════════════════════════════════════════════════════════

export type SanPhamMua = { ten: string; soLan: number };

export type ThongKeMua = {
  soDonGiao: number;
  soDonHong: number;
  soDonDangDi: number;
  tongTien: number;
  donDauAt: string | null;
  donCuoiAt: string | null;
  /** Tối đa 3 sản phẩm mua nhiều lần nhất (theo số đơn có mặt). */
  sanPham: SanPhamMua[];
  /** Đơn tái mua ghi tay — tham khảo, không vào hạng. */
  taiMua: { soDon: number; tongTien: number };
  hang: KetQuaHang;
};

const IN = (ids: number[]) =>
  sql.join(
    ids.map((i) => sql`${i}`),
    sql`, `,
  );

type DongThongKe = {
  lead_id: number;
  status: string;
  closed_at: string | null;
  real_value: string | number | null;
  value: string | number | null;
  co_don: boolean;
  so_giao: number;
  so_hong: number;
  so_dang_di: number;
  tong_tien: string | number | null;
  don_dau: string | null;
  don_cuoi: string | null;
  sp: SanPhamMua[] | null;
  tm_so: number;
  tm_tien: string | number | null;
};

function docThongKe(x: DongThongKe, now: number): ThongKeMua {
  let soDonGiao = Number(x.so_giao);
  let tongTien = Number(x.tong_tien ?? 0);
  let donDauAt = x.don_dau ? new Date(x.don_dau).toISOString() : null;
  let donCuoiAt = x.don_cuoi ? new Date(x.don_cuoi).toISOString() : null;
  // Chốt tay / nạp Sheet cũ — chưa có đơn Nhanh nào → 1 đơn theo giá trị thực chốt.
  if (!x.co_don && (x.status === "chot" || x.status === "len_don")) {
    soDonGiao = 1;
    tongTien = Number(x.real_value ?? x.value ?? 0);
    donDauAt = donCuoiAt = x.closed_at
      ? new Date(x.closed_at).toISOString()
      : null;
  }
  const soDonHong = Number(x.so_hong);
  return {
    soDonGiao,
    soDonHong,
    soDonDangDi: Number(x.so_dang_di),
    tongTien,
    donDauAt,
    donCuoiAt,
    sanPham: (x.sp ?? []).filter((s) => s && s.ten),
    taiMua: { soDon: Number(x.tm_so), tongTien: Number(x.tm_tien ?? 0) },
    hang: tinhHangKhach(
      { soDonGiao, tongTien, soDonHong, donCuoiAt },
      now,
    ),
  };
}

/**
 * Một truy vấn cho N lead: đơn Nhanh gom theo trạng thái + top sản phẩm + tái mua.
 * `where` truyền vào để cron tính cả job (theo project) hoặc màn hình tính vài chục id.
 */
/**
 * `pham` (28/09/2026 — phân quyền đơn): người KHÔNG phải admin chỉ được tính đơn GHI NHẬN
 * CHO MÌNH (lib/pham-vi-don.ts) và tiền gắn trên lead khi mình đang giữ khách. `null` =
 * toàn bộ (cron cache hạng, admin).
 */
type PhamThongKe = { donS: SQL; taiMua: SQL; uid: number } | null;

async function truyVanThongKe(where: ReturnType<typeof sql>, pham: PhamThongKe = null, theoSdt = false) {
  const tienLead = (c: "real_value" | "value") =>
    pham
      ? // Người chốt HOẶC người được giao chăm (29/09/2026) thấy tiền chốt.
        sql`case when assigned_to = ${pham.uid} or resale_user_id = ${pham.uid} then ${sql.raw(c)} end`
      : sql.raw(c);
  const donCuaToi = pham ? sql`and ${pham.donS}` : sql``;
  const taiMuaCuaToi = pham ? sql`and ${pham.taiMua}` : sql``;
  return db.execute<DongThongKe>(sql`
    with l as (
      select id, project_id, status, closed_at, ${tienLead("real_value")} as real_value, ${tienLead("value")} as value,
             right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9) as sdt9
      from leads where ${where}
    ),
    -- NHÓM HỒ SƠ (07/10/2026): theoSdt = gộp đơn của MỌI hồ sơ cùng 9 số cuối SĐT trong job
    -- (một khách có hồ sơ page chat + hồ sơ đơn Nhanh → thẻ nào cũng thấy đủ lịch sử mua).
    -- Chỉ mục leads_project_sdt9_idx (migration 0075) — biểu thức phải viết y hệt.
    nhom as (
      select l.id as goc, l.id as lead_id from l
      ${theoSdt
        ? sql`union
      select l.id, o.id from l
      join leads o on o.project_id = l.project_id
        and right(regexp_replace(coalesce(o.phone, ''), '[^0-9]', '', 'g'), 9) = l.sdt9
      where length(l.sdt9) = 9`
        : sql``}
    ),
    don as (
      select n.goc as lead_id,
             (count(*) filter (where s.status = 'da_giao'))::int as so_giao,
             (count(*) filter (where s.status in ('huy','tra_hang')))::int as so_hong,
             (count(*) filter (where s.status in ('cho_xac_nhan','da_xac_nhan','dang_giao')))::int as so_dang_di,
             coalesce(sum(s.cod_amount) filter (where s.status = 'da_giao'), 0) as tong_tien,
             min(coalesce(s.shipped_at, s.created_at)) filter (where s.status = 'da_giao') as don_dau,
             max(coalesce(s.shipped_at, s.created_at)) filter (where s.status = 'da_giao') as don_cuoi
      from (
        select s.lead_id, s.status::text as status, s.cod_amount, s.shipped_at, s.created_at
        from shipping_orders s
        where s.is_mock = false ${donCuaToi}
        union all
        -- Đơn mua TRƯỚC Nhanh nhập tay (29/11/2026, don_mua_cu): coi như đơn đã giao. Không phải
        -- admin/QL thì chỉ khi mình đang gọi / chăm khách (không phải doanh số của ai).
        select d.lead_id, 'da_giao', d.tong, d.ngay, d.ngay
        from don_mua_cu d
        ${pham
          ? sql`join leads dl on dl.id = d.lead_id where (dl.assigned_to = ${pham.uid} or dl.resale_user_id = ${pham.uid})`
          : sql``}
      ) s
      join nhom n on n.lead_id = s.lead_id
      group by n.goc
    ),
    sp as (
      select n.goc as lead_id, coalesce(p ->> 'name', p ->> 'productName') as ten, count(*)::int as so_lan
      from shipping_orders s
      join nhom n on n.lead_id = s.lead_id
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(s.raw_response -> 'products') = 'array'
             then s.raw_response -> 'products' else '[]'::jsonb end
      ) p
      where s.is_mock = false and s.status = 'da_giao' ${donCuaToi}
      group by 1, 2
    ),
    sp_top as (
      select lead_id,
             jsonb_agg(jsonb_build_object('ten', ten, 'soLan', so_lan) order by so_lan desc, ten) as sp
      from (
        select *, row_number() over (partition by lead_id order by so_lan desc, ten) as rn
        from sp where ten is not null and ten <> ''
      ) t
      where rn <= 3
      group by lead_id
    ),
    tm as (
      select n.goc as lead_id, count(*)::int as tm_so, coalesce(sum(r.value), 0) as tm_tien
      from resale_orders r join nhom n on n.lead_id = r.lead_id
      where true ${taiMuaCuaToi}
      group by n.goc
    )
    select l.id as lead_id, l.status, l.closed_at, l.real_value, l.value,
           (don.lead_id is not null) as co_don,
           coalesce(don.so_giao, 0) as so_giao,
           coalesce(don.so_hong, 0) as so_hong,
           coalesce(don.so_dang_di, 0) as so_dang_di,
           coalesce(don.tong_tien, 0) as tong_tien,
           don.don_dau, don.don_cuoi,
           sp_top.sp,
           coalesce(tm.tm_so, 0) as tm_so,
           coalesce(tm.tm_tien, 0) as tm_tien
    from l
    left join don on don.lead_id = l.id
    left join sp_top on sp_top.lead_id = l.id
    left join tm on tm.lead_id = l.id
  `);
}

/** Thống kê mua hàng + hạng cho các lead đang hiển thị (card, trang chi tiết). */
export async function thongKeMuaTheoLead(
  leadIds: number[],
  /** Người đang xem — BẮT BUỘC ở mọi trang (28/09/2026): không phải admin thì chỉ tính đơn
   *  ghi nhận cho người đó. `null` chỉ dành cho việc chạy nền. */
  nguoiXem: Pick<User, "id" | "role"> | null,
  now = Date.now(),
  /** Gộp mọi hồ sơ cùng SĐT trong job (07/10/2026) — thẻ "Thông tin khách hàng", hồ sơ 360. */
  opts: { theoSdt?: boolean } = {},
): Promise<Map<number, ThongKeMua>> {
  const ra = new Map<number, ThongKeMua>();
  const ids = [...new Set(leadIds)].filter(Number.isInteger);
  if (ids.length === 0) return ra;
  const pham: PhamThongKe =
    nguoiXem && !xemToanBoDon(nguoiXem)
      ? {
          // ĐƠN XEM ĐƯỢC (29/09/2026): của mình + mọi đơn của khách mình được giao chăm.
          donS: await dieuKienDonXemDuoc(nguoiXem, "s"),
          taiMua: dieuKienTaiMuaXemDuoc(nguoiXem, "r"),
          uid: nguoiXem.id,
        }
      : null;
  const r = await truyVanThongKe(sql`id in (${IN(ids)})`, pham, opts.theoSdt === true);
  for (const x of r.rows) ra.set(Number(x.lead_id), docThongKe(x, now));
  return ra;
}

/**
 * CACHE HẠNG vào `leads.hang_khach` — để /leads, /resale LỌC/SẮP theo hạng bằng một cột
 * thay vì gom 7k đơn mỗi lần. Card và trang chi tiết vẫn tính LIVE qua thongKeMuaTheoLead
 * (nguồn sự thật); cột này chỉ phục vụ WHERE. Gọi: cron đêm (cả job) + ngay khi đơn đổi
 * sang giao/trả/hủy (một lead).
 */
export async function capNhatHangKhach(
  opts: { projectId?: number; leadIds?: number[] },
  now = Date.now(),
): Promise<{ soLead: number; soDoi: number; theoHang: Record<HangKhach, number> }> {
  const theoHang: Record<HangKhach, number> = {
    vip: 0,
    than_thiet: 0,
    moi: 0,
    tiem_nang: 0,
    rui_ro: 0,
  };
  let where;
  if (opts.leadIds && opts.leadIds.length > 0) {
    where = sql`id in (${IN(opts.leadIds)})`;
  } else if (opts.projectId != null) {
    where = sql`project_id = ${opts.projectId}`;
  } else {
    return { soLead: 0, soDoi: 0, theoHang };
  }
  const r = await truyVanThongKe(where);
  const ids: number[] = [];
  const hangs: string[] = [];
  for (const x of r.rows) {
    const tk = docThongKe(x, now);
    ids.push(Number(x.lead_id));
    hangs.push(tk.hang.hang);
    theoHang[tk.hang.hang] += 1;
  }
  let soDoi = 0;
  // Chỉ ghi dòng có đổi — 23k lead mà đêm nào cũng ghi đè hết là bloat WAL vô ích.
  // ⚠️ Drizzle bung mảng JS trong `sql` thành tuple ($1,$2,…) chứ KHÔNG phải 1 tham số
  // mảng → unnest lỗi. Truyền literal '{1,2,3}' (vẫn là tham số) rồi ép ::int[] / ::text[].
  const CO = 2000;
  for (let i = 0; i < ids.length; i += CO) {
    const idArr = `{${ids.slice(i, i + CO).join(",")}}`;
    const hangArr = `{${hangs.slice(i, i + CO).join(",")}}`;
    const u = await db.execute(sql`
      update leads l
         set hang_khach = v.hang, hang_khach_at = now()
        from (select unnest(${idArr}::int[]) as id,
                     unnest(${hangArr}::text[]) as hang) v
       where l.id = v.id and l.hang_khach is distinct from v.hang
    `);
    soDoi += Number(u.rowCount ?? 0);
  }
  await capNhatTongMua(opts);
  return { soLead: ids.length, soDoi, theoHang };
}

/**
 * TỔNG ĐÃ MUA cho HẠNG THÀNH VIÊN (29/09/2026, lib/hang-thanh-vien.ts): tổng tiền đơn Nhanh
 * ĐÃ GIAO của mọi hồ sơ CÙNG SĐT (9 số cuối) trong job — khách mua qua 2 hồ sơ vẫn đủ hạng.
 * Không lọc theo người xem: hạng là quyền lợi của KHÁCH. Chỉ ghi dòng có đổi.
 */
async function capNhatTongMua(opts: { projectId?: number; leadIds?: number[] }): Promise<void> {
  const sdt = (a: string) =>
    sql.raw(`right(regexp_replace(coalesce(${a}.phone, ''), '[^0-9]', '', 'g'), 9)`);
  let pham;
  if (opts.leadIds && opts.leadIds.length > 0) {
    const idArr = `{${opts.leadIds.join(",")}}`;
    pham = sql`(x.project_id, ${sdt("x")}) in (
      select project_id, ${sdt("y")} from leads y where y.id = any(${idArr}::int[]))`;
  } else if (opts.projectId != null) {
    pham = sql`x.project_id = ${opts.projectId}`;
  } else return;
  await db.execute(sql`
    with k as (
      select x.id, x.project_id, ${sdt("x")} as p from leads x where ${pham}
    ),
    t as (
      select project_id, p, sum(tien)::bigint as tong from (
        select l.project_id, ${sdt("l")} as p, s.cod_amount as tien
        from shipping_orders s join leads l on l.id = s.lead_id
        where s.status = 'da_giao' and s.is_mock = false
          and (l.project_id, ${sdt("l")}) in (select project_id, p from k)
        union all
        -- Đơn mua TRƯỚC Nhanh nhập tay (29/11/2026, bảng don_mua_cu — migration 0122).
        select l.project_id, ${sdt("l")} as p, d.tong
        from don_mua_cu d join leads l on l.id = d.lead_id
        where (l.project_id, ${sdt("l")}) in (select project_id, p from k)
      ) x
      group by 1, 2
    )
    update leads l set tong_mua = coalesce(t.tong, 0)
      from k left join t on t.project_id = k.project_id and t.p = k.p
     where l.id = k.id and length(k.p) = 9 and l.tong_mua is distinct from coalesce(t.tong, 0)`);
}

/**
 * Tính lại hạng cho MỘT lead sau khi đơn đổi trạng thái — nuốt lỗi (hạng lệch 1 đêm
 * không được làm hỏng webhook/cron đồng bộ đơn).
 */
export async function capNhatHangMotLead(leadId: number): Promise<void> {
  try {
    await capNhatHangKhach({ leadIds: [leadId] });
  } catch (e) {
    console.error(`[hang-khach] lead #${leadId} lỗi:`, e);
  }
}

/**
 * DANH TÍNH KHÁC của khách trong job: tên/địa chỉ đã dùng khi lên đơn (khác với hồ sơ),
 * để CSKH nhận ra "Dung Nguyen" trên FB chính là "Nguyễn Thị Dung" trên đơn.
 */
export async function danhTinhKhac(lead: {
  id: number;
  name: string;
  address: string | null;
}): Promise<{ ten: string[]; diaChi: string[] }> {
  const r = await db.execute<{ loai: string; gia_tri: string }>(sql`
    select 'ten' as loai, customer_name as gia_tri
      from shipping_orders where lead_id = ${lead.id} and is_mock = false
    union
    select 'dia_chi', customer_address
      from shipping_orders where lead_id = ${lead.id} and is_mock = false and customer_address is not null
  `);
  // Đơn kéo từ Nhanh hay ghi "Địa chỉ: …" — bỏ tiền tố trước khi so, nếu không địa chỉ
  // y hệt hồ sơ vẫn bị coi là "địa chỉ khác".
  const boTienTo = (s: string) => s.replace(/^\s*địa\s*chỉ\s*:\s*/i, "").trim();
  const chuan = (s: string) => boTienTo(s).toLowerCase().replace(/\s+/g, " ");
  const tenGoc = chuan(lead.name);
  const diaChiGoc = lead.address ? chuan(lead.address) : "";
  const ten = new Map<string, string>();
  const diaChi = new Map<string, string>();
  for (const x of r.rows) {
    const v = boTienTo(x.gia_tri ?? "");
    if (!v) continue;
    const k = chuan(v);
    if (x.loai === "ten") {
      if (k !== tenGoc && !ten.has(k)) ten.set(k, v);
    } else if (k !== diaChiGoc && !diaChi.has(k)) diaChi.set(k, v);
  }
  return {
    ten: [...ten.values()].slice(0, 4),
    diaChi: [...diaChi.values()].slice(0, 3),
  };
}
