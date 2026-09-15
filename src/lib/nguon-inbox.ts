import { sql } from "drizzle-orm";
import { leads } from "@/db/schema";

/**
 * SỐ LẤY TỪ HỘP THƯ (Pancake bắt SĐT trong hội thoại → CRM tự tạo lead `cho_chia`, thẻ
 * "Từ page: X"). Sếp 15/09/2026: "kéo TOÀN BỘ SĐT trên page về CRM để còn resale".
 *
 * Toàn bộ = hàng nghìn số, phần lớn là khách cũ nhiều tháng. Đổ chung vào Hàng chờ với
 * lead quảng cáo vừa về thì QL không nhìn ra số nào nóng — nên Hàng chờ TÁCH LÀM HAI tab
 * (lead quảng cáo/landing · số từ page), huy hiệu trên menu chỉ đếm tab đầu.
 */
export function tuHopThuCond() {
  return sql`coalesce(${leads.sourceMeta}->>'tu_hop_thu', '') = 'true'`;
}

export function khongTuHopThuCond() {
  return sql`coalesce(${leads.sourceMeta}->>'tu_hop_thu', '') <> 'true'`;
}
