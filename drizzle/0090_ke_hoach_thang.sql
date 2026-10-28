-- 28/10/2026 — KẾ HOẠCH / MỤC TIÊU THÁNG (chủ duyệt phương án "Đặt mục tiêu tháng tới"). Lưu nguyên kế hoạch đã
-- áp dụng (mức, mục tiêu job / Shopee / đơn / khách / ngân sách QC / tuần / nguồn / nhân viên / sản phẩm / chỉ số
-- chất lượng) để theo dõi tiến độ trong tháng. Mục tiêu doanh thu job + từng người vẫn ghi vào muc_tieu_thang /
-- muc_tieu_ca_nhan như cũ (Dashboard, Sale & CSKH đọc từ đó). lib/ke-hoach-thang.ts.
CREATE TABLE IF NOT EXISTS ke_hoach_thang (
  project_id integer NOT NULL REFERENCES projects(id),
  thang text NOT NULL,
  muc text NOT NULL,
  du_lieu jsonb NOT NULL,
  updated_by integer REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, thang)
);
