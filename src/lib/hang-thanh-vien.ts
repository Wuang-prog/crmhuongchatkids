/**
 * HẠNG THÀNH VIÊN (29/09/2026 — chủ chốt): theo TỔNG ĐÃ MUA (đơn Nhanh đã giao, mọi hồ sơ
 * cùng SĐT trong job — cột `leads.tong_mua`).
 *   · Silver  : 5tr – dưới 50tr   → giảm 5%
 *   · Gold    : 50tr – dưới 100tr → giảm 10%
 *   · Diamond : từ 100tr          → giảm 12%
 * Dưới 5tr: chưa có hạng, không giảm. Đổi ngưỡng / % chỉ sửa MẢNG NÀY.
 *
 * Khác "hạng khách" cũ (VIP / thân thiết / mới / rủi ro — theo HÀNH VI mua): hạng thành
 * viên là QUYỀN LỢI giảm giá, nhân viên cần biết để áp khi lên đơn.
 */
export type KhoaHangTv = "silver" | "gold" | "diamond";

export const HANG_TV: { khoa: KhoaHangTv; ten: string; tu: number; giam: number }[] = [
  { khoa: "diamond", ten: "Diamond", tu: 100_000_000, giam: 12 },
  { khoa: "gold", ten: "Gold", tu: 50_000_000, giam: 10 },
  { khoa: "silver", ten: "Silver", tu: 5_000_000, giam: 5 },
];

export type HangTv = (typeof HANG_TV)[number];

export function hangThanhVien(tongMua: number | null | undefined): HangTv | null {
  const t = Number(tongMua ?? 0);
  return HANG_TV.find((h) => t >= h.tu) ?? null;
}

/** Còn bao nhiêu nữa thì lên hạng kế (null = đã cao nhất). */
export function conThieuLenHang(
  tongMua: number | null | undefined,
): { hang: HangTv; thieu: number } | null {
  const t = Number(tongMua ?? 0);
  const ke = [...HANG_TV].reverse().find((h) => t < h.tu);
  return ke ? { hang: ke, thieu: ke.tu - t } : null;
}

export function isKhoaHangTv(v: unknown): v is KhoaHangTv {
  return HANG_TV.some((h) => h.khoa === v);
}

/**
 * Khoảng tổng mua của một hạng — để LỌC theo hạng (30/09/2026, trang Thông tin khách
 * hàng). `den` = ngưỡng hạng kế trên (không gồm), null = không trần.
 */
export function khoangHangTv(khoa: KhoaHangTv): { tu: number; den: number | null } {
  const i = HANG_TV.findIndex((h) => h.khoa === khoa);
  return { tu: HANG_TV[i].tu, den: i > 0 ? HANG_TV[i - 1].tu : null };
}
