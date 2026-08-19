// Bất biến TIỀN dùng chung (thuần, test được) — đường tiền quan trọng nhất của CRM.
// COD = tiền hàng + phí ship − cọc. Cọc KHÔNG vượt (hàng + ship) để COD ≥ 0 VÀ để
// dùng CÙNG con số này cho payload Nhanh (COD Nhanh = goods − deposit + ship = cod).

/** Kẹp cọc trong [0, goods+shipFee] để COD không âm và khớp số phía Nhanh. */
export function clampDeposit(
  deposit: number,
  goods: number,
  shipFee: number,
): number {
  return Math.min(Math.max(deposit, 0), goods + shipFee);
}

/** COD thu hộ = hàng + ship − cọc(đã kẹp). Luôn ≥ 0. */
export function computeCod(
  goods: number,
  shipFee: number,
  deposit: number,
): number {
  return goods + shipFee - clampDeposit(deposit, goods, shipFee);
}

/** Trần tiền 1 đơn (VND) — chặn gõ thừa số 0 làm hỏng đối soát + báo cáo. */
export const MAX_MONEY_VND = 2_000_000_000;

/**
 * SÀN tiền 1 đơn (VND). Đối xứng với trần: trần chặn gõ THỪA số 0, sàn chặn gõ THIẾU.
 *
 * Audit 04/08/2026 trên dữ liệu thật: 330 lead có `real_value` < 50.000₫ (thấp nhất
 * 10₫ — rõ ràng là gõ "550" thay vì "550000"), và một lead trong số đó ĐÃ bắn Purchase
 * 780₫ lên Meta. event_id cố định nên KHÔNG rút lại được: Meta học rằng khách này chỉ
 * đáng 780₫ rồi đi tìm thêm người "giá trị thấp" giống vậy — hỏng tín hiệu tối ưu chứ
 * không chỉ lệch báo cáo. Đơn rẻ nhất công ty vẫn cao hơn 50k rất nhiều.
 *
 * Đặt ở đây (module thuần, không `server-only`) để form client và route API dùng CHUNG
 * đúng một con số — hai nơi hai ngưỡng là sale bị chặn ở chỗ này lọt ở chỗ kia.
 */
export const MIN_MONEY_VND = 50_000;

/** Giá trị đơn có đạt sàn không (dùng cho cả UI lẫn API). */
export function isAboveMoneyFloor(v: number): boolean {
  return Number.isFinite(v) && v >= MIN_MONEY_VND;
}

/**
 * Số tiền VND hợp lệ để lưu/gửi: số nguyên trong [0, 2 tỷ].
 * Chặn âm/float/NaN (lệch bigint) VÀ chặn số phi lý (gõ thừa 0 → COD sai gấp 10 lần,
 * shipper đi thu tiền theo số đó).
 */
export function isValidMoney(v: number): boolean {
  return Number.isInteger(v) && v >= 0 && v <= MAX_MONEY_VND;
}

/** 1 dòng sản phẩm trong đơn (khách mua nhiều mã). */
export type OrderLine = { quantity: number; price: number };

/**
 * Tổng tiền hàng = Σ(giá × số lượng) qua các dòng — khách mua NHIỀU sản phẩm.
 * Số lượng ≥ 1 nguyên, giá là tiền hợp lệ. Trả "invalid" nếu bất kỳ dòng nào sai hoặc
 * tổng vượt trần. Đây là "goods" đưa vào computeCod → COD Nhanh = tổng dòng − cọc + ship.
 * Số nguyên toàn bộ nên KHÔNG lệch làm tròn (lý do trước đây gộp 1 dòng, nay hết cần).
 */
export function sumOrderLines(lines: OrderLine[]): number | "invalid" {
  if (lines.length === 0) return "invalid";
  let total = 0;
  for (const l of lines) {
    if (!Number.isInteger(l.quantity) || l.quantity < 1) return "invalid";
    if (!isValidMoney(l.price)) return "invalid";
    total += l.price * l.quantity;
  }
  return isValidMoney(total) ? total : "invalid";
}
