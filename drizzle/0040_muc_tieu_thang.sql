-- 18/09/2026 — MỤC TIÊU DOANH THU THÁNG theo job (dashboard: mục tiêu, % đạt, cần/ngày).
-- Một dòng mỗi (job, tháng "YYYY-MM"); admin/QL đặt trên dashboard, sửa là ghi đè.
CREATE TABLE IF NOT EXISTS muc_tieu_thang (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  thang text NOT NULL,
  doanh_thu bigint NOT NULL,
  updated_by integer REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS muc_tieu_thang_uniq ON muc_tieu_thang (project_id, thang);
