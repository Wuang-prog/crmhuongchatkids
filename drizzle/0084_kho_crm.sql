-- 19/10/2026 — TỒN KHO TÍNH TRONG CRM (chủ: "Reset kho tồn về 0" · "Lên đơn nhanh thì kho sẽ bị trừ khi
-- đơn đã xử lý và giao thành công"; cộng = phiếu nhập Nhanh + nhập tay CRM; đơn hoàn không cộng lại).
-- Theo CỬA HÀNG Nhanh (khoa: '' = cửa hàng chung HCMAB + HC3DO, khác = businessId cửa hàng riêng).
-- Cửa hàng chưa có mốc → tab Kho hiện số Nhanh như cũ. Xem lib/kho-crm.ts.

-- Mốc reset: tồn = 0 tại moc_luc.
CREATE TABLE IF NOT EXISTS kho_moc (
  khoa text PRIMARY KEY,
  moc_luc timestamptz NOT NULL,
  boi integer REFERENCES users(id),
  ghi_chu text
);

-- Sổ đơn GIAO THÀNH CÔNG đã thấy: lúc reset ghi mọi đơn đã giao với truoc_moc = true (KHÔNG trừ);
-- đồng bộ sau đó gặp đơn mới thành công → ghi truoc_moc = false (TRỪ kho theo dòng SP của đơn).
-- nguon: 'don' = shipping_orders.id · 'san' = don_san.id (Shopee).
CREATE TABLE IF NOT EXISTS kho_don_giao (
  khoa text NOT NULL,
  nguon text NOT NULL,
  don_id integer NOT NULL,
  luc timestamptz NOT NULL DEFAULT now(),
  truoc_moc boolean NOT NULL DEFAULT false,
  PRIMARY KEY (khoa, nguon, don_id)
);

-- Bút toán nhập / điều chỉnh: phiếu Nhanh (nguon_id 'bill:<id>:<dòng>', không ghi trùng) hoặc nhập tay.
-- sl > 0 nhập, < 0 giảm (phiếu xuất tay trên Nhanh, điều chỉnh).
CREATE TABLE IF NOT EXISTS kho_nhap (
  id serial PRIMARY KEY,
  khoa text NOT NULL,
  nhanh_product_id integer NOT NULL,
  sl integer NOT NULL,
  loai text NOT NULL,
  nguon_id text NOT NULL,
  ghi_chu text,
  boi integer REFERENCES users(id),
  luc timestamptz NOT NULL DEFAULT now(),
  UNIQUE (khoa, nguon_id)
);
CREATE INDEX IF NOT EXISTS kho_nhap_khoa_luc ON kho_nhap (khoa, luc);
