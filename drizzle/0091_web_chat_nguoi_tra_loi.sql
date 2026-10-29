-- 30/10/2026 — CHAT WEBSITE: GHI NHẬN NHÂN VIÊN ĐÃ TRẢ LỜI TỪNG TIN (chủ: "biết chính xác nhân viên nào đã trả
-- lời từng tin nhắn", "chỉ nhân viên CRM nhìn thấy"). Người gửi lấy từ phiên đăng nhập ở MÁY CHỦ khi gửi.
--   nv_user_id = tài khoản CRM đã gửi (giữ lịch sử kể cả khi tài khoản bị khoá; xoá hẳn → null).
--   nv (cột cũ)  = TÊN LÚC GỬI (snapshot) — vì tên hiển thị đổi được và web không còn nhận tên thật.
-- Tin cũ (trước ngày này) không có nv_user_id → vẫn hiện bằng tên trong cột nv như trước. lib/web-chat-db.ts.
ALTER TABLE web_chat_tin ADD COLUMN IF NOT EXISTS nv_user_id integer REFERENCES users(id) ON DELETE SET NULL;
