-- KỊCH BẢN SALE HỌC TỪ HỘI THOẠI (05/11/2026). Chỉ hội thoại khách để lại SĐT + địa chỉ. SIMI chỉ dùng mục đã duyệt.
CREATE TABLE IF NOT EXISTS kich_ban_dot (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  pham_vi text NOT NULL,
  trang_thai text NOT NULL DEFAULT 'cho',
  ids integer[] NOT NULL DEFAULT '{}',
  con_tro integer NOT NULL DEFAULT 0,
  batch_id text,
  batch_loai text,
  batch_ids integer[] NOT NULL DEFAULT '{}',
  so_doc integer NOT NULL DEFAULT 0,
  chi_phi_usd numeric(10,4) NOT NULL DEFAULT 0,
  loi text,
  tao_boi integer REFERENCES users(id),
  tao_luc timestamptz NOT NULL DEFAULT now(),
  xong_luc timestamptz
);
CREATE INDEX IF NOT EXISTS kich_ban_dot_tt ON kich_ban_dot (trang_thai);

CREATE TABLE IF NOT EXISTS kich_ban_doc (
  conversation_id integer PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  project_id integer NOT NULL REFERENCES projects(id),
  dot_id integer NOT NULL REFERENCES kich_ban_dot(id),
  co_don boolean NOT NULL DEFAULT false,
  tinh_huong text NOT NULL,
  do_tuoi text NOT NULL,
  ket_qua jsonb NOT NULL,
  luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS kich_ban_doc_job ON kich_ban_doc (project_id, tinh_huong);

CREATE TABLE IF NOT EXISTS kich_ban_sale (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  dot_id integer REFERENCES kich_ban_dot(id),
  loai text NOT NULL,
  ma text NOT NULL,
  tieu_de text NOT NULL,
  noi_dung text NOT NULL,
  so_ht integer NOT NULL DEFAULT 0,
  so_co_don integer NOT NULL DEFAULT 0,
  trang_thai text NOT NULL DEFAULT 'nhap',
  duyet_boi integer REFERENCES users(id),
  duyet_luc timestamptz,
  cap_nhat_luc timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, loai, ma)
);
