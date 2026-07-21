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

/** Số tiền VND hợp lệ để lưu/gửi: số nguyên ≥ 0 (chặn âm/float/NaN → lệch bigint). */
export function isValidMoney(v: number): boolean {
  return Number.isInteger(v) && v >= 0;
}
