-- 28/09/2026 — TIN NHẮN NHANH GIỐNG PANCAKE (chủ gửi ảnh bảng mẫu câu Pancake): mỗi mẫu có
-- ký tự tắt (tieu_de), CHỦ ĐỀ, nội dung và NHIỀU ẢNH (mẫu "fb.xanh" của shop có 9 ảnh).
-- Ảnh lưu là link content.pancake.vn (bền) — gửi đi bằng cách tải lên Pancake lúc gửi.
ALTER TABLE tin_nhan_nhanh ADD COLUMN IF NOT EXISTS chu_de text;
ALTER TABLE tin_nhan_nhanh ADD COLUMN IF NOT EXISTS anh text[] NOT NULL DEFAULT '{}';
