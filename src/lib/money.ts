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
