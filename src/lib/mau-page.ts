/**
 * MÀU NHẬN DIỆN PAGE (28/09/2026 — chủ: "khi gộp page không biết ib từ page nào, thêm hiệu
 * ứng cho từng page"). Mỗi page một màu, gán theo THỨ TỰ trong job (danh sách page xếp
 * theo tên) chứ không băm tên — băm thì 2 page dễ trùng màu, thứ tự thì 10 page đầu chắc
 * chắn khác nhau. Màu đặc; nền nhạt pha bằng color-mix nên hợp cả nền sáng lẫn tối.
 */
export const MAU_PAGE = [
  "#2563eb", // xanh dương
  "#e11d48", // hồng đỏ
  "#059669", // xanh lá
  "#d97706", // cam vàng
  "#7c3aed", // tím
  "#0891b2", // xanh ngọc
  "#ea580c", // cam
  "#c026d3", // tím hồng
  "#65a30d", // xanh chuối
  "#475569", // xám
] as const;

export function mauPageTheoThuTu(i: number): string {
  return MAU_PAGE[((i % MAU_PAGE.length) + MAU_PAGE.length) % MAU_PAGE.length];
}

/** Bảng id page → màu, theo đúng thứ tự danh sách truyền vào. */
export function bangMauPage(ds: { id: number }[]): Map<number, string> {
  return new Map(ds.map((p, i) => [p.id, mauPageTheoThuTu(i)]));
}

/** Chữ tắt page cho chấm nhỏ trên ảnh đại diện: "Hương Chất Kids" → "HC". */
export function chuTatPage(ten: string | null | undefined): string {
  const tu = (ten ?? "").trim().split(/\s+/).filter(Boolean);
  if (tu.length === 0) return "?";
  const ra = tu.length === 1 ? tu[0].slice(0, 2) : tu[0][0] + tu[1][0];
  return ra.toUpperCase();
}

/** Nền nhạt của màu page (dùng cho nhãn). */
export function nenNhat(mau: string, phanTram = 14): string {
  return `color-mix(in oklch, ${mau} ${phanTram}%, transparent)`;
}
