-- 01/10/2026 — HC COS có TÀI KHOẢN + APP Nhanh riêng (chủ: "HC COS là Project riêng và bên
-- Nhanh.vn cũng riêng"). App ID dùng cột nhanh_app_id sẵn có; khoá bí mật app mã hoá ở đây.
-- Token webhook riêng dùng cột webhook_token_cipher (có sẵn từ 21/08, nay mới nối vào webhook).
ALTER TABLE nhanh_settings ADD COLUMN IF NOT EXISTS nhanh_app_secret_cipher text;
