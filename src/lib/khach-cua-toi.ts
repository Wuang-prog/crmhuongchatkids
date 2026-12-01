import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { dkDonCuaNguoi } from "@/lib/doanh-thu-team";
import { chuanHoaTen } from "@/lib/nhan-su-ban-hang";
import { docNhanSuBanHang } from "@/lib/so-lieu-ban-hang";

/**
 * KHÁCH CỦA TÔI (01/12/2026 — chủ: "các sale, CSKH, resale sẽ có thể nhìn thấy được khách hàng của
 * chính mình để có thể chủ động chăm sóc. Đặc biệt là các bạn sale page").
 *
 * Sale page gần như KHÔNG có khách "được giao" (assigned_to / resale_user_id) — họ bán trong hộp thư
 * và trên Nhanh. Nên "của tôi" = MỘT trong ba:
 *  1. được giao gọi (`assigned_to`) hoặc giao chăm (`resale_user_id`);
 *  2. từng có ĐƠN GHI NHẬN CHO MÌNH — đơn bấm từ CRM (`created_by`) hoặc đơn Nhanh mang tên NV của
 *     mình ở bảng nhân sự (cùng luật doanh số `dkDonCuaNguoi`);
 *  3. hội thoại page nối khách mang THẺ TÊN Pancake của mình (bảng nhân sự) hoặc giao cho mình.
 * Gộp theo SĐT 9 số trong job (như `tong_mua`): khách có hồ sơ page + hồ sơ đơn Nhanh vẫn là một.
 *
 * Trả SUBQUERY các SĐT 9 số → dùng `<biểu thức 9 số> in (${sub})`.
 */
const s9 = (a: string) => sql.raw(`right(regexp_replace(coalesce(${a}.phone, ''), '[^0-9]', '', 'g'), 9)`);

export async function s9KhachCuaToi(projectId: number, userId: number): Promise<SQL> {
  const ns = (await docNhanSuBanHang(projectId)).filter((d) => d.userId === userId);
  const the = [...new Set(ns.flatMap((d) => d.thePancake).map(chuanHoaTen).filter(Boolean))];
  const dkThe = the.length
    ? sql` or exists (select 1 from unnest(c.nhan) x
              where lower(btrim(regexp_replace(normalize(x, NFC), '\\s+', ' ', 'g'))) in (${sql.join(the.map((t) => sql`${t}`), sql`, `)}))`
    : sql``;
  return sql`
    select ${s9("l")} from leads l
      where l.project_id = ${projectId} and (l.assigned_to = ${userId} or l.resale_user_id = ${userId})
    union
    select ${s9("l")} from shipping_orders s join leads l on l.id = s.lead_id
      where s.project_id = ${projectId} and s.is_mock = false and ${dkDonCuaNguoi(ns, "s", userId)}
    union
    select ${s9("l")} from conversations c join leads l on l.id = c.lead_id
      where c.project_id = ${projectId} and (c.assigned_to = ${userId}${dkThe})`;
}

/** Biểu thức 9 số cuối SĐT của bảng `leads` không bí danh (truy vấn Drizzle builder). */
export const S9_LEADS = sql.raw(`right(regexp_replace(coalesce("leads"."phone", ''), '[^0-9]', '', 'g'), 9)`);
