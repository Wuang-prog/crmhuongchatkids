-- HỎI AI cho nhân sự (05/11/2026): kho kiến thức sản phẩm đã duyệt + nhật ký câu hỏi + cấu hình thử nghiệm.
CREATE TABLE IF NOT EXISTS kho_kien_thuc (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  ma_web text,
  ten text NOT NULL,
  url_nguon text,
  noi_dung text NOT NULL DEFAULT '',
  noi_dung_web text,
  web_da_doi boolean NOT NULL DEFAULT false,
  trang_thai text NOT NULL DEFAULT 'nhap',
  duyet_boi integer REFERENCES users(id),
  duyet_luc timestamptz,
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS kho_kien_thuc_web_uniq ON kho_kien_thuc (project_id, ma_web);
CREATE INDEX IF NOT EXISTS kho_kien_thuc_tt_idx ON kho_kien_thuc (project_id, trang_thai);

CREATE TABLE IF NOT EXISTS hoi_ai_nhat_ky (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  user_id integer NOT NULL REFERENCES users(id),
  cau_hoi text NOT NULL,
  tra_loi text NOT NULL DEFAULT '',
  model text NOT NULL,
  token_vao bigint NOT NULL DEFAULT 0,
  token_ra bigint NOT NULL DEFAULT 0,
  chi_phi_usd numeric(10,4) NOT NULL DEFAULT 0,
  danh_gia integer,
  tao_luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hoi_ai_nhat_ky_nguoi_idx ON hoi_ai_nhat_ky (user_id, tao_luc);
CREATE INDEX IF NOT EXISTS hoi_ai_nhat_ky_job_idx ON hoi_ai_nhat_ky (project_id, tao_luc);

ALTER TABLE ai_cau_hinh ADD COLUMN IF NOT EXISTS hoi_ai_nguoi integer[] NOT NULL DEFAULT '{}';
ALTER TABLE ai_cau_hinh ADD COLUMN IF NOT EXISTS hoi_ai_model text;
