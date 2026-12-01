-- SIMI TỰ CHẠY THEO LỊCH (agent giai đoạn 3, 01/12/2026, lib/simi-bao-cao.ts).
--  · loai 'sang': báo cáo sáng của JOB cho chủ + QL (user_id NULL), ky = ngày được báo cáo (hôm qua).
--  · loai 'tuan': tổng kết tuần của TỪNG nhân viên, ky = thứ Hai của tuần được tổng kết.
-- Số + bất thường do máy tính (du_lieu, bat_thuong); Claude viết loi_nhan + nhan_xet (có thể trống khi AI tắt).
CREATE TABLE IF NOT EXISTS simi_bao_cao (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id integer REFERENCES users(id) ON DELETE CASCADE,
  loai text NOT NULL CHECK (loai IN ('sang', 'tuan')),
  ky date NOT NULL,
  du_lieu jsonb NOT NULL DEFAULT '{}'::jsonb,
  bat_thuong jsonb NOT NULL DEFAULT '[]'::jsonb,
  loi_nhan text NOT NULL DEFAULT '',
  nhan_xet jsonb NOT NULL DEFAULT '{}'::jsonb,
  co_ai boolean NOT NULL DEFAULT false,
  model text,
  chi_phi_usd numeric(10, 4) NOT NULL DEFAULT 0,
  da_bao boolean NOT NULL DEFAULT false,
  tao_luc timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS simi_bao_cao_khoa ON simi_bao_cao (project_id, coalesce(user_id, 0), loai, ky);
CREATE INDEX IF NOT EXISTS simi_bao_cao_user_idx ON simi_bao_cao (user_id, loai, ky DESC);
