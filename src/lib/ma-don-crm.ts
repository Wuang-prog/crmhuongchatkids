/**
 * MÃ ĐƠN CRM GỬI NHANH (`channel.appOrderId`) — 19/10/2026, test: ma-don-crm.test.ts.
 *
 * Nhanh chặn trùng theo appOrderId ("Đơn hàng: 4717-r2 đã tồn tại"). Lần đầu = id khách, các lần
 * sau `<id>-r<n>`. Trước đây n = (số đơn CRM đã lên) + 1 — nhưng cách đếm đã đổi 2 lần (13/10:
 * chỉ đếm đơn CRM bấm), nên khách có đơn cũ đánh số theo cách đếm cũ bị cấp LẠI mã đã dùng: khách
 * #4717 có đơn gõ tay trên Nhanh + đơn CRM "4717-r2" (22/09, lúc còn đếm cả đơn gõ tay) → 19/10
 * CRM đếm được 1 → lại "4717-r2" → Nhanh từ chối 3 lần.
 *
 * Nay: lấy số LỚN NHẤT trong các mã CRM đã dùng THÀNH CÔNG cho khách (gốc "4717" = 1) rồi +1.
 * Lần bấm lỗi (chưa có mã đơn Nhanh) KHÔNG tính → bấm lại dùng lại đúng mã đó (Nhanh chặn trùng
 * nếu lần trước thật ra đã tạo — lưới chống đơn đôi giữ nguyên).
 */
export function maDonTiepTheo(leadId: number, daDung: (string | null | undefined)[]): string {
  const goc = String(leadId);
  let lonNhat = 0;
  for (const m of daDung) {
    const s = (m ?? "").trim();
    if (s === goc) lonNhat = Math.max(lonNhat, 1);
    const k = s.startsWith(`${goc}-r`) ? Number(s.slice(goc.length + 2)) : NaN;
    if (Number.isInteger(k) && k > 0) lonNhat = Math.max(lonNhat, k);
  }
  return lonNhat === 0 ? goc : `${goc}-r${lonNhat + 1}`;
}
