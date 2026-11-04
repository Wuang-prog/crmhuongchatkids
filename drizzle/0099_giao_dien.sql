-- Giao diện theo từng tài khoản (05/11/2026). NULL = Mặc định.
ALTER TABLE users ADD COLUMN IF NOT EXISTS giao_dien text;
