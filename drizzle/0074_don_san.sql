-- 05/10/2026 — DOANH THU SÀN TMĐT (chủ: "thêm phần doanh thu bên shopee vào CRM. Doanh thu
-- shopee có trên Nhanh. Để rõ shopee, để tách nguồn doanh thu"). Đơn Shopee trên Nhanh
-- (saleChannel 42) KHÔNG có SĐT khách → import đơn thường (shipping_orders, gắn lead theo
-- SĐT) bỏ qua hết (HCMAB 30 ngày: 212 đơn). Lưu BẢNG RIÊNG: không tạo lead, không lẫn vào
-- doanh thu đơn CRM/Nhanh hiện có — báo cáo cộng thành một nguồn tách bạch (lib/don-san.ts).
CREATE TABLE IF NOT EXISTS don_san (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  nhanh_order_id text NOT NULL UNIQUE,
  -- 'shopee' (saleChannel 42)
  san text NOT NULL,
  kenh integer NOT NULL,
  shop_id text,
  -- Mã đơn trên sàn (channel.appOrderId)
  ma_san text,
  -- Trạng thái CRM đã quy đổi (mapNhanhStatus) + mã Nhanh gốc
  trang_thai text NOT NULL,
  trang_thai_nhanh integer,
  -- Tiền hàng = Σ products.totalAmount (cùng cách tính tiền hàng đơn Nhanh)
  tien_hang numeric NOT NULL DEFAULT 0,
  -- Phí sàn (carrier.ecomFee) · shop thực nhận (payment.businessPayment)
  phi_san numeric NOT NULL DEFAULT 0,
  thuc_nhan numeric NOT NULL DEFAULT 0,
  so_luong integer NOT NULL DEFAULT 0,
  -- [{id, ma, ten, sl, tien}]
  san_pham jsonb NOT NULL DEFAULT '[]'::jsonb,
  tao_luc timestamptz NOT NULL,
  raw jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS don_san_project_tao_idx ON don_san (project_id, tao_luc);
