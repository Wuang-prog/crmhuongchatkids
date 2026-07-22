import { isNull, isNotNull, lt, or } from "drizzle-orm";
import { leads } from "@/db/schema";

/**
 * MỤC 11 — chỉ lead ĐÃ GIAO THÀNH CÔNG mới vào hàng chờ resale.
 *
 * Nguồn `delivered_at`: webhook Nhanh (đơn "đã giao") · Đối soát COD "đã nhận" (thu
 * tiền = đã giao) · nút "Đánh dấu đã giao" (giao rồi chưa thu tiền).
 *
 * GRANDFATHER: lead chốt TRƯỚC ngày cắt giữ luật cũ (vẫn vào hàng chờ dù chưa có mốc
 * giao) để không mất việc chăm đang có; lead chốt TỪ ngày cắt bắt buộc delivered_at.
 * (closed_at null = dữ liệu cũ/import → coi như grandfather.)
 */
export const RESALE_DELIVERED_GATE_FROM = new Date("2026-07-23T00:00:00+07:00");

/** Lead có đủ điều kiện vào hàng chờ resale không (đã giao HOẶC grandfathered). */
export function isResaleEligible(lead: {
  deliveredAt: Date | null;
  closedAt: Date | null;
}): boolean {
  if (lead.deliveredAt) return true;
  if (!lead.closedAt) return true; // dữ liệu cũ không rõ ngày chốt → grandfather
  return lead.closedAt < RESALE_DELIVERED_GATE_FROM;
}

/** Điều kiện Drizzle (WHERE) cho hàng chờ resale: đã giao HOẶC chốt trước ngày cắt. */
export function resaleEligibleCond() {
  return or(
    isNotNull(leads.deliveredAt),
    isNull(leads.closedAt),
    lt(leads.closedAt, RESALE_DELIVERED_GATE_FROM),
  );
}
