-- ĐƠN CTV (10/11/2026 — chủ: "tổng hợp doanh thu đơn về của từng CTV để tính lương", chỉ đơn ĐẦU lên từ đơn web khách đặt qua
-- link CTV). Lúc lên đơn Nhanh, CRM ghi mã CTV + đơn web gốc vào vận đơn — báo cáo đọc thẳng, không còn ghép theo SĐT.
ALTER TABLE shipping_orders ADD COLUMN IF NOT EXISTS ma_ctv text;
ALTER TABLE shipping_orders ADD COLUMN IF NOT EXISTS web_lead_id integer;
CREATE INDEX IF NOT EXISTS shipping_orders_web_lead_idx ON shipping_orders (web_lead_id) WHERE web_lead_id IS NOT NULL;
