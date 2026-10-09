-- 09/10/2026 — ẢNH ĐẠI DIỆN KHÁCH (chủ: "kéo cho tôi tất cả Avatar cá nhân của khách hàng").
-- Pancake có đường ảnh riêng từng khách: pages.fm/api/v1/pages/<page>/avatar/<psid> chuyển tiếp
-- (301) sang ảnh JPEG công khai trên content.pancake.vn. Lưu LINK đó vào hội thoại; cron
-- keo-pancake kéo dần (lib/anh-dai-dien.ts). `khach_avatar_luc` = đã thử lúc nào (kể cả khách
-- không có ảnh) để không hỏi lại mãi.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS khach_avatar text;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS khach_avatar_luc timestamptz;
CREATE INDEX IF NOT EXISTS conversations_avatar_cho_idx ON conversations (tin_cuoi_at DESC)
  WHERE khach_avatar_luc IS NULL AND lead_id IS NOT NULL;
