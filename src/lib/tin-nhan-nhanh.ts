/**
 * TIN NHẮN NHANH — biến chèn trong nội dung (21/09/2026).
 *
 * Câu mẫu mà cứng đơ thì người bán vẫn phải sửa tay tên khách mỗi lần gửi — vừa mất
 * thời gian vừa hay quên, gửi "Chào mẹ {ten}" nguyên văn cho khách. Nên hỗ trợ đúng
 * MỘT NHÚM biến, thay ngay lúc chèn vào ô trả lời (không phải lúc gửi) để người bán
 * NHÌN THẤY câu hoàn chỉnh trước khi bấm Enter.
 *
 * Biến không biết thì GIỮ NGUYÊN, không xoá: người viết mẫu nhìn thấy "{gia}" còn nguyên
 * là biết mình gõ sai tên biến; xoá âm thầm thì câu cụt mà không ai hiểu vì sao.
 * Biến biết nhưng THIẾU DỮ LIỆU (khách chưa có tên) → thay bằng chuỗi lùi hợp lý.
 *
 * Thuần, test ở tin-nhan-nhanh.test.ts.
 */

export type BienTinNhan = {
  /** Tên khách trong hội thoại. */
  ten?: string | null;
  /** SĐT khách (nếu hội thoại đã nối hồ sơ). */
  sdt?: string | null;
  /** Tên nhân viên đang trả lời. */
  sale?: string | null;
};

/** Biến hỗ trợ + chuỗi dùng khi thiếu dữ liệu — hiện cả ở phần hướng dẫn trên giao diện. */
export const BIEN_HO_TRO: { khoa: keyof BienTinNhan; moTa: string; lui: string }[] = [
  { khoa: "ten", moTa: "tên khách", lui: "mẹ" },
  { khoa: "sdt", moTa: "SĐT khách", lui: "" },
  { khoa: "sale", moTa: "tên bạn", lui: "shop" },
];

export function thayBienTinNhan(mau: string, bien: BienTinNhan): string {
  if (!mau) return "";
  return mau.replace(/\{(\w+)\}/g, (nguyenVan, khoa: string) => {
    const dinhNghia = BIEN_HO_TRO.find((b) => b.khoa === khoa);
    // Biến lạ → giữ nguyên để người viết mẫu tự thấy mình gõ sai.
    if (!dinhNghia) return nguyenVan;
    const v = bien[dinhNghia.khoa];
    const sach = typeof v === "string" ? v.trim() : "";
    return sach || dinhNghia.lui;
  });
}

/** Lọc danh sách theo từ khoá — khớp cả tiêu đề lẫn nội dung, bỏ dấu hoa/thường. */
export function locTinNhanNhanh<T extends { tieuDe: string; noiDung: string }>(
  ds: T[],
  tu: string,
): T[] {
  const q = tu.trim().toLowerCase();
  if (!q) return ds;
  return ds.filter(
    (t) =>
      t.tieuDe.toLowerCase().includes(q) || t.noiDung.toLowerCase().includes(q),
  );
}

export const TIEU_DE_TOI_DA = 60;
export const NOI_DUNG_TOI_DA = 2000;
