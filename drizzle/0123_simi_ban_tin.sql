-- TĂNG DOANH THU CÙNG SIMI (01/12/2026, lib/simi-goi-y.ts). Mỗi người × job × ngày VN một bản tin:
-- việc hôm nay + khách SIMI gợi ý chăm (máy chọn) + lời nhắn / câu mở lời (Claude viết, có thể trống
-- khi AI tắt). Sinh lúc 8h sáng (cron thông báo, kèm báo đẩy) hoặc khi người đó mở trang.
CREATE TABLE IF NOT EXISTS simi_ban_tin (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  ngay date NOT NULL,
  viec jsonb NOT NULL DEFAULT '{}'::jsonb,
  goi_y jsonb NOT NULL DEFAULT '[]'::jsonb,
  loi_nhan text NOT NULL DEFAULT '',
  -- leadId → câu mở lời Claude viết.
  mo_loi jsonb NOT NULL DEFAULT '{}'::jsonb,
  co_ai boolean NOT NULL DEFAULT false,
  model text,
  chi_phi_usd numeric(10, 4) NOT NULL DEFAULT 0,
  da_bao boolean NOT NULL DEFAULT false,
  tao_luc timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, project_id, ngay)
);
CREATE INDEX IF NOT EXISTS simi_ban_tin_ngay_idx ON simi_ban_tin (ngay);
