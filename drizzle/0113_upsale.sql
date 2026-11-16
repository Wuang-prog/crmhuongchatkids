-- UPSALE TRÊN ĐƠN WEB (16/11/2026 — chủ: đơn web sau khi chốt, resale gọi xác minh và upsale thêm; vẫn MỘT đơn Nhanh nhưng phải tách
-- nguồn Web và nguồn Upsale để tính lương). Lúc lên / sửa đơn, sale đánh dấu từng dòng sản phẩm là Upsale; CRM lưu tiền phần upsale
-- (sau chiết khấu dòng) + người upsale. Báo cáo nguồn: Web = tiền hàng − upsale; dòng nguồn riêng "Upsale (đơn web)".
ALTER TABLE shipping_orders ADD COLUMN IF NOT EXISTS tien_upsale bigint;
ALTER TABLE shipping_orders ADD COLUMN IF NOT EXISTS upsale_by integer;
CREATE INDEX IF NOT EXISTS shipping_orders_upsale_idx ON shipping_orders (project_id, upsale_by) WHERE tien_upsale > 0;
