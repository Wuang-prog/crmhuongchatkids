import { SHIPPING_META, type ShippingStatusValue } from "@/lib/shipping-meta";

// Nhãn trạng thái -> mã, để đọc ngược từ nội dung nhật ký.
const NHAN_TO_STATUS = new Map(
  (Object.entries(SHIPPING_META) as [ShippingStatusValue, { label: string }][]).map(
    ([k, m]) => [m.label, k],
  ),
);

export type MocDon = { status: ShippingStatusValue; luc: Date };

/**
 * DÒNG THỜI GIAN TRẠNG THÁI của MỘT đơn (mục 14 đội vận hành).
 *
 * Dựng từ `lead_activities` đã tải sẵn ở trang lead — KHÔNG cần cột mốc riêng hay bảng
 * lịch sử (tránh migration). Mỗi lần đổi trạng thái, `apDungTrangThai` ghi
 * "Nhanh cập nhật đơn {id}: {label}" kèm giờ; ta đọc ngược ra {status, giờ}. Mốc đầu
 * luôn là "tạo đơn" (cho_xac_nhan) tại createdAt.
 */
export function dongThoiGianDon(
  nhanhOrderId: string | null,
  createdAt: Date,
  activities: { content: string | null; createdAt: Date }[],
): MocDon[] {
  const moc: MocDon[] = [{ status: "cho_xac_nhan", luc: createdAt }];
  if (nhanhOrderId) {
    const dau = `Nhanh cập nhật đơn ${nhanhOrderId}: `;
    for (const a of activities) {
      if (!a.content || !a.content.startsWith(dau)) continue;
      const nhan = a.content
        .slice(dau.length)
        .replace(" (đồng bộ định kỳ)", "")
        .trim();
      const st = NHAN_TO_STATUS.get(nhan);
      if (st) moc.push({ status: st, luc: a.createdAt });
    }
  }
  moc.sort((a, b) => a.luc.getTime() - b.luc.getTime());
  // Bỏ mốc TRÙNG liên tiếp — đồng bộ định kỳ ghi lại cùng trạng thái nhiều lần.
  const ra: MocDon[] = [];
  for (const m of moc) {
    if (ra.length && ra[ra.length - 1].status === m.status) continue;
    ra.push(m);
  }
  return ra;
}
