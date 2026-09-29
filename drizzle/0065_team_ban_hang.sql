-- 01/10/2026 — Doanh thu team + dashboard Sale page (chủ: "admin có công cụ chia các sale
-- thành từng nhóm"; dashboard có Mục tiêu / Đạt %).
CREATE TABLE IF NOT EXISTS nhom_ban_hang (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  ten text NOT NULL,
  thu_tu integer NOT NULL DEFAULT 0,
  updated_by integer REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nhom_ban_hang_project_idx ON nhom_ban_hang (project_id);
ALTER TABLE nhan_su_ban_hang ADD COLUMN IF NOT EXISTS nhom_ban_hang_id integer REFERENCES nhom_ban_hang(id) ON DELETE SET NULL;
CREATE TABLE IF NOT EXISTS muc_tieu_ca_nhan (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  nhan_su_id integer NOT NULL REFERENCES nhan_su_ban_hang(id) ON DELETE CASCADE,
  thang text NOT NULL,
  doanh_thu bigint NOT NULL,
  updated_by integer REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS muc_tieu_ca_nhan_uniq ON muc_tieu_ca_nhan (nhan_su_id, thang);
