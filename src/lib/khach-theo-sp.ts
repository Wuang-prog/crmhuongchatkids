import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { cuaHangCuaJob } from "@/lib/kho";
import { dongSpSql, maDongSql, slDongSql } from "@/lib/tien-hang-don";
import { canSeeWholesale } from "@/lib/wholesale";
import { khopSanPham, type BoLocKhachSp } from "@/lib/khach-theo-sp-thuan";

// ════════════════════════════════════════════════════════════════════════════
// KHÁCH ĐÃ MUA SẢN PHẨM (30/10/2026). Đọc dòng SP trong đơn Nhanh của job (dongSpSql — cả định dạng v2 cũ),
// khớp theo MÃ SP Nhanh. "Một khách" = cùng 9 số cuối SĐT trong job (như lịch sử mua / hạng thành viên);
// SĐT hỏng → theo hồ sơ. Không tính đơn huỷ / hoàn / mock.
// QUYỀN (chỗ gọi truyền vào): admin / QL → mọi khách của job; nhân viên → chỉ khách mình gọi (assigned_to)
// hoặc chăm (resale_user_id). Luôn bỏ khách admin đã ẩn; khách sỉ chỉ admin thấy (như ô tìm khách).
// ════════════════════════════════════════════════════════════════════════════

export type SpDanhMuc = { nhanhId: number; ten: string; ma: string | null };
export type PhamVi = { tatCa: boolean; user: Pick<User, "id" | "role"> };

/** Vai trò xem toàn bộ khách của job ở tính năng này. */
export function laXemTatCa(user: Pick<User, "role"> & { xemTatCaKhach?: boolean }): boolean {
  // 06/12/2026 — cờ theo tài khoản (users.xem_tat_ca_khach, vd Như Quỳnh Sale): xem mọi khách của job.
  if (user.xemTatCaKhach) return true;
  // 03/11/2026 — chủ: "tài khoản Quỳnh HC COS phần khách theo sản phẩm không dùng được như tài khoản Tâm".
  // CSKH chăm cả tệp khách của job (HC COS không giao khách theo người → trước đây trang luôn trống),
  // và trang Thông tin khách hàng vốn đã cho CSKH xem mọi khách của job.
  return user.role === "admin" || user.role === "ql" || user.role === "cskh";
}

/** Danh mục SP của cửa hàng Nhanh mà job dùng (gồm cả mã đã ngừng — khách cũ vẫn đã mua). */
export async function danhMucSpJob(projectId: number): Promise<SpDanhMuc[]> {
  const ch = await cuaHangCuaJob(projectId);
  if (!ch) return [];
  const r = await db.execute<{ nhanh_id: number; name: string; code: string | null }>(sql`
    select nhanh_id, name, code from nhanh_products where business_id = ${ch.khoa} order by active desc, name`);
  return r.rows.map((x) => ({ nhanhId: Number(x.nhanh_id), ten: x.name, ma: x.code }));
}

const HUY = sql`('huy', 'tra_hang')`;
const sdt9 = (a: string) => sql.raw(`right(regexp_replace(coalesce(${a}.phone, ''), '[^0-9]', '', 'g'), 9)`);

/** Tìm SP theo tên / mã (không dấu) + số khách đã mua mỗi SP (đơn chưa huỷ / hoàn) — nhóm "Sản phẩm" ở /search. */
export async function timSanPhamCoKhach(projectId: number, q: string, gioiHan = 8): Promise<(SpDanhMuc & { soKhach: number })[]> {
  const ds = (await danhMucSpJob(projectId)).filter((s) => khopSanPham(s, q));
  if (!ds.length) return [];
  const ids = ds.slice(0, 60).map((s) => s.nhanhId);
  const r = await db.execute<{ sp: string; so_khach: number }>(sql`
    select d.sp, count(distinct case when length(${sdt9("l")}) = 9 then ${sdt9("l")} else l.id::text end)::int as so_khach
    from (
      select s.lead_id, ${maDongSql("p")} as sp
      from shipping_orders s, jsonb_array_elements(${dongSpSql("s")}) p
      where s.project_id = ${projectId} and s.is_mock = false and s.nhanh_order_id is not null and s.status not in ${HUY}
    ) d join leads l on l.id = d.lead_id
    where d.sp in (${sql.join(ids.map((i) => sql`${String(i)}`), sql`, `)})
    group by d.sp`);
  const dem = new Map(r.rows.map((x) => [String(x.sp), Number(x.so_khach)]));
  return ds
    .slice(0, 60)
    .map((s) => ({ ...s, soKhach: dem.get(String(s.nhanhId)) ?? 0 }))
    .sort((a, b) => b.soKhach - a.soKhach)
    .slice(0, gioiHan);
}

export type KhachMuaSp = {
  leadId: number;
  ten: string;
  sdt: string | null;
  soLan: number;
  soLuong: number;
  ganNhat: string;
  dauTien: string;
  tongMua: number;
  nguoiGoi: string | null;
  nguoiCham: string | null;
};

/** Danh sách khách đã mua (tối đa 5.000 khách). */
export async function khachDaMuaSp(projectId: number, b: BoLocKhachSp, pv: PhamVi): Promise<KhachMuaSp[]> {
  if (!b.sp.length) return [];
  const inSp = (ids: number[]) => sql`(${sql.join(ids.map((i) => sql`${String(i)}`), sql`, `)})`;
  const trangThai = b.dangXuLy ? sql`s.status not in ${HUY}` : sql`s.status = 'da_giao'`;
  const khoa = sql.raw(`case when length(right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9)) = 9
      then 'sdt:' || right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9) else 'hs:' || l.id end`);
  const dongDon = (dk: SQL) => sql`
    select s.id as don_id, s.lead_id, s.created_at, ${maDongSql("p")} as sp, ${slDongSql("p")} as sl
    from shipping_orders s, jsonb_array_elements(${dongSpSql("s")}) p
    where s.project_id = ${projectId} and s.is_mock = false and s.nhanh_order_id is not null and ${dk}`;
  const r = await db.execute<{
    lead_id: number; ten: string; sdt: string | null; so_lan: number; so_luong: string; gan_nhat: string; dau_tien: string;
    tong_mua: string | null; nguoi_goi: string | null; nguoi_cham: string | null;
  }>(sql`
    with mua as (
      select ${khoa} as khoa, d.don_id, d.sl, d.created_at
      from (${dongDon(trangThai)}) d join leads l on l.id = d.lead_id
      where d.sp in ${inSp(b.sp)}
        ${b.ky ? sql`and d.created_at >= now() - make_interval(days => ${b.ky})` : sql``}
    ), g as (
      select khoa, count(distinct don_id)::int as so_lan, sum(sl) as so_luong, max(created_at) as gan_nhat, min(created_at) as dau_tien
      from mua group by khoa
      ${b.lau ? sql`having max(created_at) <= now() - make_interval(days => ${b.lau})` : sql``}
    ), hs as (
      -- Hồ sơ đại diện của khách: hồ sơ mới nhất cùng SĐT mà người xem ĐƯỢC THẤY (phạm vi + ẩn + sỉ).
      -- 03/11/2026: trước là LATERAL quét lại mọi hồ sơ của job cho TỪNG khách (320 khách × 11k hồ sơ, mỗi lần
      -- regexp SĐT) → 9–12 giây, bấm lọc tưởng không ăn. Nay chuẩn hoá SĐT MỘT lượt rồi ghép theo khoá.
      select distinct on (x.k) x.*
      from (
        select ${khoa} as k, l.id, l.name, l.phone, l.tong_mua, l.assigned_to, l.resale_user_id, l.created_at
        from leads l
        where l.project_id = ${projectId}
          and l.an_luc is null and l.gop_vao is null and l.kho_loai_luc is null
          ${canSeeWholesale(pv.user) ? sql`` : sql`and l.wholesale = false`}
          ${pv.tatCa ? sql`` : sql`and (l.assigned_to = ${pv.user.id} or l.resale_user_id = ${pv.user.id})`}
      ) x
      where x.k in (select khoa from g)
      order by x.k, x.created_at desc
    )
    select h.id as lead_id, h.name as ten, h.phone as sdt, g.so_lan, g.so_luong, g.gan_nhat, g.dau_tien,
           h.tong_mua, ug.display_name as nguoi_goi, uc.display_name as nguoi_cham
    from g
    join hs h on h.k = g.khoa
    left join users ug on ug.id = h.assigned_to
    left join users uc on uc.id = h.resale_user_id
    where true
      ${b.tru.length ? sql`and g.khoa not in (
        select ${khoa} from (${dongDon(sql`s.status not in ${HUY}`)}) d join leads l on l.id = d.lead_id where d.sp in ${inSp(b.tru)})` : sql``}
    order by ${b.xep === "nhieu" ? sql`g.so_luong desc, g.gan_nhat desc` : b.xep === "lau" ? sql`g.gan_nhat asc` : sql`g.gan_nhat desc`}
    limit 5000`);
  return r.rows.map((x) => ({
    leadId: Number(x.lead_id),
    ten: x.ten,
    sdt: x.sdt,
    soLan: Number(x.so_lan),
    soLuong: Number(x.so_luong) || 0,
    ganNhat: new Date(x.gan_nhat).toISOString(),
    dauTien: new Date(x.dau_tien).toISOString(),
    tongMua: Number(x.tong_mua) || 0,
    nguoiGoi: x.nguoi_goi,
    nguoiCham: x.nguoi_cham,
  }));
}
