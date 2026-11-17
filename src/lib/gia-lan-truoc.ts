import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { giaLanTruocTuDon, type GiaLanTruoc } from "./gia-lan-truoc-thuan";

/**
 * GIÁ KHÁCH NÀY MUA LẦN TRƯỚC theo mã SP (17/11/2026). Khách = mọi hồ sơ cùng 9 số cuối SĐT
 * trong job (như hồ sơ 360). Chỉ đơn thật đã lên Nhanh, trừ huỷ / hoàn. 30 đơn gần nhất là đủ.
 * Chỉ trả giá + ngày (không lộ người bán / mã đơn). Lỗi đọc → {} (form vẫn lên đơn bình thường).
 */
export async function giaLanTruocCuaKhach(projectId: number, leadId: number, phone: string | null): Promise<Record<string, GiaLanTruoc>> {
  try {
    const duoi = (phone ?? "").replace(/\D/g, "").slice(-9);
    const r = await db.execute<{ created_at: string; raw_request: unknown; raw_response: unknown }>(sql`
      select s.created_at, s.raw_request, s.raw_response
      from shipping_orders s
      where s.project_id = ${projectId}
        and s.is_mock = false and s.nhanh_order_id is not null
        and s.status not in ('huy', 'tra_hang')
        and s.lead_id in (
          select ${leadId}::int
          union
          select id from leads where project_id = ${projectId} and ${duoi.length === 9}
            and right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9) = ${duoi}
        )
      order by s.created_at desc
      limit 30`);
    return giaLanTruocTuDon(r.rows.map((x) => ({ createdAt: x.created_at, rawRequest: x.raw_request, rawResponse: x.raw_response })));
  } catch {
    return {};
  }
}
