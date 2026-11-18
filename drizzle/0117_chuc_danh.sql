-- CHỨC DANH ĐỘI BÁN THEO THÁNG (18/11/2026 — chủ: Sale / Resale / CSKH xếp NS < 100 triệu, PS 100–dưới 300 triệu,
-- LS từ 300 triệu, theo DOANH THU THÁNG TRƯỚC; tháng 11 lấy số tháng 10). Mỗi dòng = chức danh của một tài khoản TRONG một
-- tháng (thang = tháng áp dụng), kèm doanh thu tháng trước đã dùng để xếp. Doanh thu cùng nguồn tab Sale & CSKH / Lương.
CREATE TABLE IF NOT EXISTS chuc_danh_thang (
  thang text NOT NULL,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ma text NOT NULL,
  doanh_thu bigint NOT NULL DEFAULT 0,
  tinh_luc timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (thang, user_id)
);
CREATE INDEX IF NOT EXISTS chuc_danh_thang_user_idx ON chuc_danh_thang (user_id, thang);
