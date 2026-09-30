import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Khách này có dấu vết tiền không (quyết định xóa hẳn hay ẩn) — dùng cả ở trang để báo trước. */
export async function coDauVetTien(leadId: number): Promise<boolean> {
  const r = await db.execute<{ co: boolean }>(sql`
    select (l.status in ('chot', 'len_don') or l.capi_purchase_sent
            or exists (select 1 from shipping_orders s where s.lead_id = l.id)
            or exists (select 1 from resale_orders r where r.lead_id = l.id)) as co
    from leads l where l.id = ${leadId}`);
  return r.rows[0]?.co === true;
}
