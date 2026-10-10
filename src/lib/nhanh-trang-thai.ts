/**
 * TRẠNG THÁI ĐƠN NHANH — đúng bảng chính thức (10/10/2026, developers.nhanh.group/pos/model-constant).
 * Chủ: "Phần tình trạng đơn hàng vẫn đang chưa khớp với dữ liệu trên nhanh". CRM gộp 18 mã Nhanh
 * vào 6 nhóm (shipping_orders.status, dùng cho doanh thu / COD); màn Tình trạng đơn hiện ĐÚNG
 * chữ Nhanh từ `shipping_orders.nhanh_trang_thai` (migration 0081). Test: nhanh-trang-thai.test.ts.
 */

export const TEN_TRANG_THAI_NHANH: Record<number, string> = {
  54: "Đơn mới",
  55: "Đang xác nhận",
  56: "Đã xác nhận",
  57: "Chờ khách xác nhận",
  42: "Đang đóng gói",
  40: "Đã đóng gói",
  43: "Chờ thu gom",
  73: "Đổi kho xuất hàng",
  59: "Đang chuyển",
  60: "Thành công",
  61: "Thất bại",
  71: "Đang chuyển hoàn",
  74: "Xác nhận hoàn",
  72: "Đã chuyển hoàn",
  58: "Hãng vận chuyển hủy đơn",
  63: "Khách hủy",
  64: "Hệ thống hủy",
  68: "Hết hàng",
};

/** Thứ tự hiện trên màn (theo dòng chảy đơn). */
export const THU_TU_TRANG_THAI_NHANH = [54, 55, 56, 57, 42, 40, 43, 73, 59, 60, 61, 71, 74, 72, 58, 63, 64, 68];

/**
 * Mã đã KẾT THÚC thật trên Nhanh — thôi hỏi lại. Lưu ý: 61 Thất bại / 71 Đang chuyển hoàn /
 * 74 Xác nhận hoàn / 58 HVC huỷ CHƯA kết thúc (Nhanh còn chuyển tiếp sang 72 hoặc giao lại),
 * dù CRM xếp chúng vào nhóm trả hàng / huỷ.
 */
export const MA_KET_THUC_NHANH = [60, 63, 64, 68, 72];

export function tenTrangThaiNhanh(ma: number | null | undefined): string | null {
  return ma != null && ma in TEN_TRANG_THAI_NHANH ? TEN_TRANG_THAI_NHANH[ma] : null;
}

/** Đọc mã trạng thái số từ dòng đơn Nhanh v3 (`info.status`) / webhook (`status`). */
export function maTrangThaiNhanh(raw: unknown): number | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const info = (r.info ?? {}) as Record<string, unknown>;
  const v = Number(info.status ?? r.status);
  return Number.isInteger(v) && v > 0 ? v : null;
}
