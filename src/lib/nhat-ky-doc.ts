import { formatDateTime } from "@/lib/format";
import { STATUS_META } from "@/lib/status-meta";

/**
 * NHẬT KÝ LEAD → CÂU NGƯỜI ĐỌC.
 *
 * `lead_activities.content` lưu thứ máy ghi: "moi → chot", "note: …",
 * "ngày giao: 2026-09-14T00:00:00.000Z". Sale/CSKH đọc thấy chữ lạ và giờ UTC lệch
 * 7 tiếng (soi tận mắt 14/09/2026). Dịch LÚC HIỆN — không sửa dữ liệu cũ, mã nào không
 * biết thì giữ nguyên, không đoán. Dùng ở Nhật ký chi tiết lead và dòng "ghi chú gần
 * nhất" trên card danh sách.
 */
export function dichNoiDungNhatKy(
  type: string,
  content: string | null,
): string | null {
  if (!content) return content;
  if (type === "doi_trang_thai") {
    return content.replace(/\b[a-z_]+\b/g, (ma) =>
      ma in STATUS_META
        ? STATUS_META[ma as keyof typeof STATUS_META].label
        : ma,
    );
  }
  if (type === "cham_soc") {
    // Bản ghi cũ (trước 14/09/2026): "ngày giao: <ISO> · hẹn chăm sóc: <ISO> · note: …".
    return content
      .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, (iso) =>
        formatDateTime(iso),
      )
      .replace(/(^|· )note: /, "$1")
      .replace(/(^|· )ngày giao: /, "$1Ngày giao: ")
      .replace(/(^|· )hẹn chăm sóc: /, "$1Hẹn chăm sóc: ");
  }
  return content;
}
