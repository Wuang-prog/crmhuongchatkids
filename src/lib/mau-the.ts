import type { CSSProperties } from "react";

/**
 * MÀU THẺ kiểu Pancake — phần THUẦN dùng được cả client (25/09/2026). Màu thật lấy từ
 * API thẻ của Pancake (`layMauThePancake`), map theo tên thẻ đã chuẩn hoá.
 */

/** Khoá tra màu: NFC, gộp khoảng trắng, không hoa thường ("Thu Huyền " = "thu huyền"). */
export function khoaThe(ten: string): string {
  return ten.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Chữ trên nền màu phải đọc được: nền sáng (vàng #ffc53d của "Thắm") dùng chữ tối, nền
 * tối (#100507 của "Linhh") dùng chữ trắng. Độ sáng tương đối theo WCAG.
 */
export function chuTrenNen(hex: string): "#ffffff" | "#1c1917" {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "#ffffff";
  const n = parseInt(m[1], 16);
  const kenh = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * kenh[0] + 0.7152 * kenh[1] + 0.0722 * kenh[2];
  // Điểm cân bằng tương phản giữa trắng và gần-đen.
  return L > 0.179 ? "#1c1917" : "#ffffff";
}

/** Style cho một thẻ: `dam` = đang chọn (nền đặc); còn lại nền nhạt viền màu như Pancake. */
export function kieuThe(hex: string | undefined, dam: boolean): CSSProperties | undefined {
  if (!hex) return undefined;
  return dam
    ? { backgroundColor: hex, borderColor: hex, color: chuTrenNen(hex) }
    : {
        backgroundColor: `color-mix(in oklab, ${hex} 16%, white)`,
        borderColor: `color-mix(in oklab, ${hex} 45%, white)`,
        color: `color-mix(in oklab, ${hex} 78%, black)`,
      };
}
