import { isNotNull, or } from "drizzle-orm";
import { leads } from "@/db/schema";

/**
 * CHỈ khách ĐÃ NHẬN HÀNG THÀNH CÔNG mới vào hàng chờ chăm sóc sau bán (chốt với sếp
 * 23/07/2026 — mục 13 & 16). Chốt đơn thôi CHƯA đủ: hàng chưa tới tay thì chưa có gì
 * để chăm, và chia sớm làm resale gọi nhầm khách chưa nhận.
 *
 * Nguồn `delivered_at`: webhook Nhanh (đơn "đã giao") · đồng bộ đơn Nhanh · nút
 * "Đánh dấu đã giao" (giao rồi chưa thu tiền).
 *
 * ĐÃ GỠ "grandfather" (trước đây lead chốt trước 23/07 vẫn lọt vào dù chưa giao — khiến
 * hàng chờ hiện TOÀN BỘ khách đã chốt, đúng lỗi sếp báo).
 */

/** Đủ điều kiện VÀO HÀNG CHỜ chia cho resale: BẮT BUỘC đã giao. */
export function isResaleEligible(lead: { deliveredAt: Date | null }): boolean {
  return lead.deliveredAt != null;
}

/** WHERE cho HÀNG CHỜ chia: chỉ khách đã nhận hàng. */
export function resaleEligibleCond() {
  return isNotNull(leads.deliveredAt);
}

/**
 * WHERE cho DANH SÁCH ĐANG CHĂM (khác hàng chờ): đã giao HOẶC đã được giao cho 1 resale.
 * Giữ nhánh "đã gán" để khách đang chăm dở (gán từ trước khi siết luật) KHÔNG biến mất
 * khỏi màn của người đang phụ trách.
 */
export function resaleVisibleCond() {
  return or(isNotNull(leads.deliveredAt), isNotNull(leads.resaleUserId));
}
