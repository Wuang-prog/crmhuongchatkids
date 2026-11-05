-- TỒN ĐẦU THEO NGÀY + PHIẾU NHẬP KHO trong CRM (05/11/2026). Mỗi mã một dòng tồn đầu theo cửa hàng.
CREATE TABLE IF NOT EXISTS kho_ton_dau (
  khoa text NOT NULL,
  nhanh_product_id integer NOT NULL,
  ngay date NOT NULL,
  sl integer NOT NULL CHECK (sl >= 0),
  gia_tri bigint NOT NULL DEFAULT 0,
  ghi_chu text,
  boi integer REFERENCES users(id),
  luc timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (khoa, nhanh_product_id)
);

CREATE TABLE IF NOT EXISTS kho_phieu_nhap (
  id serial PRIMARY KEY,
  khoa text NOT NULL,
  so_phieu text,
  ngay date NOT NULL,
  ncc text,
  nguoi_giao text,
  nv_mua text,
  dien_giai text,
  tong_tien bigint NOT NULL DEFAULT 0,
  tien_ck bigint NOT NULL DEFAULT 0,
  gia_tri bigint NOT NULL DEFAULT 0,
  boi integer REFERENCES users(id),
  luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS kho_phieu_nhap_khoa_ngay ON kho_phieu_nhap (khoa, ngay DESC);

CREATE TABLE IF NOT EXISTS kho_phieu_nhap_dong (
  id serial PRIMARY KEY,
  phieu_id integer NOT NULL REFERENCES kho_phieu_nhap(id) ON DELETE CASCADE,
  nhanh_product_id integer NOT NULL,
  sl integer NOT NULL CHECK (sl > 0),
  don_gia bigint NOT NULL DEFAULT 0,
  ty_le_ck numeric(5,2) NOT NULL DEFAULT 0,
  tien_ck bigint NOT NULL DEFAULT 0,
  gia_tri bigint NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS kho_phieu_nhap_dong_phieu ON kho_phieu_nhap_dong (phieu_id);
