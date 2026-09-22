-- 21/09/2026 — NGUỒN ĐƠN THEO TỪNG NGƯỜI + ĐỐI CHIẾU NGUỒN NHANH GHI NHẬN.
--
-- 1) Nguồn/mã NV Nhanh riêng cho một người (chủ: đơn Thuỷ Tiên phải vào nguồn CSKH).
--    Không có dòng ở đây thì vẫn dùng nguồn cố định của job (TLsale).
CREATE TABLE IF NOT EXISTS nhanh_nguon_nhan_su (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  user_id integer NOT NULL REFERENCES users(id),
  traffic_source text NOT NULL,
  traffic_source_id integer,
  nhanh_sale_id integer,
  updated_by integer REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS nhanh_nguon_nhan_su_uniq
  ON nhanh_nguon_nhan_su (project_id, user_id);

-- 2) Nguồn mà NHANH đang ghi cho từng đơn (đọc lại khi đồng bộ) — để so với nguồn CRM
--    gửi đi và cảnh báo khi đơn bị sửa nguồn trên Nhanh sau lúc tạo.
ALTER TABLE shipping_orders ADD COLUMN IF NOT EXISTS nhanh_traffic_source text;
ALTER TABLE shipping_orders ADD COLUMN IF NOT EXISTS nhanh_traffic_source_at timestamptz;
