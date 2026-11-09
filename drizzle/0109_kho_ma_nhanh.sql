-- Gắn tay mã Nhanh cho mục Kho kiến thức (09/11/2026): sale tìm hoặc bấm thẻ mã đó ra đúng nội dung.
ALTER TABLE kho_kien_thuc ADD COLUMN IF NOT EXISTS ma_nhanh text[] NOT NULL DEFAULT '{}';
