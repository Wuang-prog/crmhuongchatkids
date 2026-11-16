-- ĐƠN NHANH GỘP NHIỀU ĐƠN WEB (16/11/2026 — chủ: khách đặt web 2 lần, sale gộp 2 đơn + upsale thành MỘT đơn Nhanh; ghép 1-1 làm
-- upsale sai). Danh sách hồ sơ đơn web (leads.id, tu_web) mà đơn Nhanh này gồm — ghi lúc lên đơn (sale tích "Gộp") hoặc admin
-- "Ghép đơn web" ở tab Upsale website. Đối chiếu ghép theo danh sách này TRƯỚC, rồi mới theo SĐT.
ALTER TABLE shipping_orders ADD COLUMN IF NOT EXISTS web_lead_ids integer[];
CREATE INDEX IF NOT EXISTS shipping_orders_web_lead_ids_idx ON shipping_orders USING gin (web_lead_ids) WHERE web_lead_ids IS NOT NULL;
