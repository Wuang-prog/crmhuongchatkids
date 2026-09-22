-- 21/09/2026 — TIN NHẮN NHANH: câu trả lời lưu sẵn theo job, cả đội dùng chung.
CREATE TABLE IF NOT EXISTS tin_nhan_nhanh (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  tieu_de text NOT NULL,
  noi_dung text NOT NULL,
  nguoi_tao integer NOT NULL REFERENCES users(id),
  so_lan_dung integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tin_nhan_nhanh_job_idx
  ON tin_nhan_nhanh (project_id, so_lan_dung DESC);
