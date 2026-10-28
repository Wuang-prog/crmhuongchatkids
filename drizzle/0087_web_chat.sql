-- 28/10/2026 — CHAT WEBSITE huongchatkids.vn trong CRM (tài liệu "Gui nguoi code CRM - chat web" của shop).
-- Web giữ bản gốc; CRM lưu bản sao để hiện danh sách / lịch sử nhanh và nhận tin qua webhook.
-- lib/web-chat*.ts.
CREATE TABLE IF NOT EXISTS web_chat_phien (
  phien text PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  ten text,
  sdt text,
  trang text,
  so_tin integer NOT NULL DEFAULT 0,
  chua_doc integer NOT NULL DEFAULT 0,
  tin_cuoi text,
  tin_cuoi_tu text,
  tin_cuoi_luc timestamptz,
  lead_id integer REFERENCES leads(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS web_chat_phien_luc ON web_chat_phien (project_id, tin_cuoi_luc DESC);

CREATE TABLE IF NOT EXISTS web_chat_tin (
  ma text PRIMARY KEY,
  phien text NOT NULL REFERENCES web_chat_phien(phien) ON DELETE CASCADE,
  luc timestamptz NOT NULL,
  tu text NOT NULL,
  noi_dung text NOT NULL DEFAULT '',
  nv text,
  dk jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS web_chat_tin_phien_luc ON web_chat_tin (phien, luc);
