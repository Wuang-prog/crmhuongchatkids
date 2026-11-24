-- SỬA MENU (24/11/2026 — chủ: "chức năng edit có thể thêm hoặc ẩn các tab"): mỗi tài khoản tự ẩn tab ở thanh bên.
-- Danh sách href đã ẩn; null / [] = hiện đủ. Chỉ là giao diện — KHÔNG đổi quyền vào trang.
ALTER TABLE users ADD COLUMN IF NOT EXISTS menu_an jsonb;
