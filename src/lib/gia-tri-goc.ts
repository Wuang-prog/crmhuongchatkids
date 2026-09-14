import { sql, type SQL } from "drizzle-orm";
import { leads } from "@/db/schema";

/**
 * GIÁ TRỊ ĐƠN GỐC của một khách — "cơ hội gốc" theo cách chị QL gọi.
 *
 * Vì sao cần (14/09/2026): "Doanh số nhận" của người chăm sóc (tổng giá trị khách được
 * giao trong tháng) đang tính bằng `coalesce(real_value, value)` của lead. Nhưng
 * `real_value` bị GHI ĐÈ mỗi lần lên đơn tái mua (ship-actions: `realValue: goodsSauCK`)
 * — nên DS nhận của tháng 7 nhảy số khi khách đó mua lại vào tháng 9. Đo thật:
 * 146/1.834 khách đã giao CSKH có real_value khác đơn gốc, DS nhận lệch ~60 triệu.
 * Chị QL nhìn bảng tháng cũ thấy số đổi, không biết vì sao.
 *
 * Định nghĩa chốt: **COD của đơn Nhanh ĐẦU TIÊN** của khách. Kiểm trên 3.154 khách chỉ
 * có một đơn: 3.128 (99,2%) khớp y nguyên real_value — tức đây đúng là số CRM vốn ghi
 * nhận lúc khách vào, trước khi bị đè. Khách chưa có đơn nào trong CRM thì lấy
 * real_value/value như cũ.
 *
 * Trả SQL MỚI mỗi lần gọi (không cache) để nhúng được vào nhiều truy vấn cùng lúc.
 */
export function giaTriDonGocSql(): SQL<number> {
  return sql<number>`coalesce(
    (select so.cod_amount
       from shipping_orders so
      where so.lead_id = ${leads.id}
        and so.nhanh_order_id is not null
        and not so.is_mock
      order by so.created_at asc
      limit 1),
    ${leads.realValue},
    ${leads.value},
    0
  )`;
}

/** Tổng giá trị đơn gốc — dùng trong `select` có `group by`. */
export function tongGiaTriDonGocSql(): SQL<number> {
  return sql<number>`coalesce(sum(${giaTriDonGocSql()}), 0)::bigint`;
}
