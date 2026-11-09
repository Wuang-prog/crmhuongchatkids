-- ẢNH TRONG KHO KIẾN THỨC (09/11/2026): quản lý thêm ảnh thật của sản phẩm để SIMI so hình tốt hơn.
-- JPEG đã thu nhỏ ở trình duyệt (<= 230KB), lưu base64 trong DB để đi cùng bản sao lưu database.
CREATE TABLE IF NOT EXISTS kho_kien_thuc_anh (
  id serial PRIMARY KEY,
  kho_id integer NOT NULL REFERENCES kho_kien_thuc(id) ON DELETE CASCADE,
  project_id integer NOT NULL REFERENCES projects(id),
  du_lieu text NOT NULL,
  mo_ta text,
  so_lan_loi integer NOT NULL DEFAULT 0,
  tao_boi integer REFERENCES users(id),
  tao_luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS kho_kien_thuc_anh_kho_idx ON kho_kien_thuc_anh (kho_id);
CREATE INDEX IF NOT EXISTS kho_kien_thuc_anh_project_idx ON kho_kien_thuc_anh (project_id);
