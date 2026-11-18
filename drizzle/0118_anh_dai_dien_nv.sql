-- ẢNH ĐẠI DIỆN NHÂN VIÊN (18/11/2026 — chủ: "Phần hồ sơ cá nhân có thể thay đổi ảnh đại diện"). Ảnh JPEG vuông ~256px thu nhỏ
-- trên máy người dùng, lưu BẢNG RIÊNG (users được đọc ở mọi request — không nhét vài chục KB vào đó). users.anh_dai_dien_luc =
-- mốc đổi ảnh, làm phiên bản đường dẫn /api/anh-nv/<id>?v=<mốc> (trình duyệt nhớ lâu, đổi ảnh là đổi link).
CREATE TABLE IF NOT EXISTS anh_dai_dien_nv (
  user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  du_lieu text NOT NULL,
  luc timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS anh_dai_dien_luc timestamptz;
