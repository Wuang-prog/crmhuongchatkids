// ════════════════════════════════════════════════════════════════════════════
// CHỨC DANH ĐỘI BÁN — phần THUẦN (18/11/2026, test ở chuc-danh-thuan.test.ts).
// Chủ: "Sale / Resale / CSKH: doanh thu dưới 100 triệu NS (New Sale), từ 100 đến dưới 300 triệu PS (Potential Sale),
// từ 300 triệu trở lên LS (Leader Sale). Lấy doanh thu từ tháng 10 để làm dữ liệu, các tháng sau lấy doanh thu tháng
// trước đó. NS nền bạc, PS nền vàng, LS nền đen."
// → chức danh của tháng M = xếp theo doanh thu tháng M−1 (tháng 11/2026 dùng số tháng 10). Phần CSDL ở chuc-danh.ts.
// ════════════════════════════════════════════════════════════════════════════

export const CHUC_DANH = [
  { ma: "NS", ten: "New Sale", tu: 0 },
  { ma: "PS", ten: "Potential Sale", tu: 100_000_000 },
  { ma: "LS", ten: "Leader Sale", tu: 300_000_000 },
] as const;
export type MaChucDanh = (typeof CHUC_DANH)[number]["ma"];

/** Tháng đầu tiên có chức danh (chủ: "lấy doanh thu từ tháng 10" → áp dụng từ tháng 11/2026). */
export const THANG_BAT_DAU = "2026-11";

export function xepChucDanh(doanhThu: number): MaChucDanh {
  let ma: MaChucDanh = "NS";
  for (const c of CHUC_DANH) if (doanhThu >= c.tu) ma = c.ma;
  return ma;
}

export function tenChucDanh(ma: string): string {
  return CHUC_DANH.find((c) => c.ma === ma)?.ten ?? ma;
}

/** "YYYY-MM" → tháng liền trước. */
export function thangTruoc(thang: string): string {
  const [y, m] = thang.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** Tháng hiện tại có áp dụng chức danh chưa (trước tháng 11/2026 thì chưa). */
export function coChucDanh(thang: string): boolean {
  return thang >= THANG_BAT_DAU;
}

/**
 * Số tháng trước còn có thể đổi trong vài ngày đầu tháng (đơn hoàn / huỷ về muộn) → tính lại tối đa mỗi 6 giờ cho tới hết
 * ngày 5; từ ngày 6 chức danh của tháng giữ cố định.
 */
export function canTinhLai(ngayTrongThang: number, tinhLuc: Date | null, now: number): boolean {
  if (!tinhLuc) return true;
  if (ngayTrongThang > 5) return false;
  return now - tinhLuc.getTime() > 6 * 3_600_000;
}

