/**
 * MÃ LỖI API → CÂU TIẾNG VIỆT cho người bán hàng đọc.
 *
 * Các route `/api/**` trả `{ error: "not_your_lead" }` — đúng cho máy, nhưng toast hiện
 * "Lưu thất bại (not_your_lead)" thì sale đứng hình, chụp màn hình gửi quản lý, mất cả
 * buổi (soi tận mắt 14/09/2026 bằng tài khoản sale). Bảng này gom MỘT chỗ; màn nào cũng
 * gọi `loiTiengViet(data?.error, res.status, "Chưa lưu được")`.
 *
 * Quy ước: câu nói điều NGƯỜI DÙNG LÀM ĐƯỢC TIẾP ("nhờ quản lý chuyển", "tải lại trang"),
 * không giải thích cơ chế. Mã lạ vẫn kèm trong ngoặc để báo lại người sửa.
 */
const BANG: Record<string, string> = {
  // Quyền / phiên
  unauthorized: "Phiên đăng nhập đã hết — tải lại trang và đăng nhập lại.",
  forbidden: "Bạn không có quyền làm việc này.",
  khong_du_quyen: "Bạn không có quyền làm việc này.",
  chua_co_key_ai: "Chưa cài API key cho Trợ lý AI — admin vào trang Trợ lý AI để dán key.",
  ai_tu_choi: "AI không soạn được gợi ý cho hội thoại này.",
  ai_tra_sai_dinh_dang: "AI trả kết quả lỗi — bấm gợi ý lại.",
  chua_co_tin: "Hội thoại chưa có tin nào để gợi ý.",
  qua_nhieu_anh: "Mỗi lần gửi tối đa 10 ảnh.",
  chi_gui_anh: "Chỉ gửi được tệp ảnh.",
  anh_qua_lon: "Ảnh quá lớn (tối đa 10 MB).",
  anh_khong_trong_thu_vien: "Ảnh này không còn trong thư viện — tải lại danh sách ảnh.",
  khong_tai_duoc_anh: "Không tải được ảnh từ thư viện Pancake — thử lại.",
  kenh_chua_gui_duoc_anh: "Kênh này chưa gửi ảnh được — chỉ page nối qua Pancake.",
  not_member_of_project: "Bạn không thuộc job của khách này.",
  not_member: "Bạn không thuộc job này.",
  project_required: "Chưa chọn job — chọn job ở góc trên trước.",
  no_project: "Chưa chọn job — chọn job ở góc trên trước.",
  project_not_found: "Không thấy job này.",
  wrong_project: "Khách này thuộc job khác.",

  // Lead
  lead_not_found: "Không tìm thấy khách này — có thể vừa bị xoá.",
  khong_thay_lead: "Không tìm thấy khách này — có thể vừa bị xoá.",
  khong_thay: "Không tìm thấy dữ liệu — tải lại trang.",
  invalid_lead_id: "Đường dẫn khách không hợp lệ.",
  not_your_lead:
    "Khách này do người khác phụ trách — nhờ quản lý chuyển cho bạn.",
  some_leads_not_found:
    "Một vài khách trong danh sách không còn — tải lại trang rồi chọn lại.",
  too_many_leads: "Chọn ít khách hơn mỗi lần.",
  wholesale_lead_forbidden: "Khách sỉ không thao tác ở đây.",
  status_changed_concurrently:
    "Người khác vừa đổi trạng thái khách này — tải lại trang để xem bản mới.",
  invalid_status: "Trạng thái không hợp lệ.",
  real_value_required: "Nhập giá trị đơn khi chốt.",
  invalid_value: "Số tiền không hợp lệ — nhập số lớn hơn 0.",
  len_don_requires_order:
    "Chưa có đơn giao — lên đơn Nhanh trước rồi mới chuyển sang Lên đơn.",
  lead_not_closed: "Khách này chưa ở trạng thái đã chốt.",
  lead_not_assigned_resale: "Khách này chưa được giao cho ai chăm sóc.",
  name_and_phone_required: "Nhập đủ tên và số điện thoại.",
  nothing_to_update: "Không có gì thay đổi để lưu.",

  // Chia / giao người
  same_user: "Người nhận trùng với người đang giữ.",
  to_user_invalid_or_inactive: "Tài khoản nhận không tồn tại hoặc đã khoá.",
  to_user_not_member_of_project: "Người nhận không thuộc job này.",
  telesale_invalid_or_inactive: "Tài khoản sale không tồn tại hoặc đã khoá.",
  telesale_not_member_of_project: "Sale này không thuộc job.",
  resale_user_invalid_or_inactive:
    "Tài khoản chăm sóc không tồn tại hoặc đã khoá.",
  resale_user_not_member_of_project: "Người chăm sóc này không thuộc job.",

  // Đơn
  order_not_found: "Không thấy đơn này — có thể đã bị xoá.",
  not_your_order: "Đơn này của người khác ghi.",
  order_id_required: "Thiếu mã đơn.",
  locked_after_capi: "Đơn đã báo lên Facebook Ads nên khoá — nhờ quản trị sửa.",
  nhanh_not_configured: "Job này chưa cắm Nhanh.vn — nhờ quản lý cấu hình.",
  closedAt_out_of_range:
    "Ngày chốt phải trong vòng 60 ngày gần đây và không ở tương lai.",
  invalid_closedAt: "Ngày chốt không hợp lệ — chọn lại ngày.",

  // Dữ liệu vào
  invalid_json: "Dữ liệu gửi lên bị lỗi — tải lại trang rồi thử lại.",
  thieu_du_lieu: "Thiếu thông tin — kiểm tra lại các ô rồi thử lại.",
  thieu_id: "Thiếu mã — tải lại trang rồi thử lại.",
  mapping_required: "Chưa ghép cột — chọn cột tương ứng trước.",
  visitor_id_required: "Thiếu mã phiên.",

  // Hệ thống
  internal_error:
    "Hệ thống gặp lỗi — thử lại sau một phút; vẫn lỗi thì báo quản lý.",
  server_error:
    "Hệ thống gặp lỗi — thử lại sau một phút; vẫn lỗi thì báo quản lý.",
  sync_failed: "Đồng bộ thất bại — thử lại sau.",
  token_decrypt_failed: "Khoá kết nối bị hỏng — nhờ quản trị nối lại kênh.",
  invalid_token: "Khoá không hợp lệ.",
  invalid_secret: "Khoá không hợp lệ.",
  webhook_not_configured: "Chưa cấu hình webhook.",
  no_rows: "Không có dòng nào để xử lý.",
  task_not_found: "Không thấy việc này.",
};

/**
 * @param ma      `data?.error` từ API (có thể undefined khi body không phải JSON)
 * @param status  mã HTTP — dùng khi không có mã lỗi
 * @param macDinh câu mở đầu cho lỗi lạ, vd "Chưa lưu được" → "Chưa lưu được — thử lại. (xyz)"
 */
export function loiTiengViet(
  ma: unknown,
  status?: number,
  macDinh = "Thao tác chưa thành công",
): string {
  const s = typeof ma === "string" ? ma : "";
  if (s && BANG[s]) return BANG[s];
  // API đã trả câu tiếng Việt (có dấu cách / chữ có dấu) thì hiện nguyên.
  if (s && /[\sÀ-ỹ]/.test(s)) return s;
  if (status === 401) return BANG.unauthorized;
  if (status === 403) return BANG.forbidden;
  if (status === 404) return "Không tìm thấy dữ liệu — tải lại trang.";
  if (status === 409) return "Dữ liệu vừa bị người khác đổi — tải lại trang.";
  if (status && status >= 500) return BANG.internal_error;
  if (!s && (status === 0 || status === undefined))
    return `${macDinh} — kiểm tra mạng rồi thử lại.`;
  return `${macDinh} — thử lại. (${s || status})`;
}
