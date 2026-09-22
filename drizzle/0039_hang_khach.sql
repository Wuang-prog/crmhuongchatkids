-- 18/09/2026 — HỒ SƠ KHÁCH + HẠNG KHÁCH + GỢI Ý NỐI THEO TÊN.
-- 1) Hạng khách cache trên leads (lib/hang-khach.ts + lib/ho-so-khach.ts). Cột chỉ phục vụ
--    lọc/sắp ở /leads, /resale; giá trị hiển thị tính live từ shipping_orders.
--    Điền lần đầu: curl /api/cron/tinh-hang-khach (Bearer CRON_SECRET) — hoặc chờ cron đêm.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS hang_khach text;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS hang_khach_at timestamptz;
CREATE INDEX IF NOT EXISTS leads_project_hang_idx ON leads (project_id, hang_khach);
-- 2) Hộp thư gợi ý hồ sơ trùng tên (lib/goi-y-ghep-lead.ts): tra `lower(trim(name))` trong
--    job mỗi lần mở hội thoại chưa nối — không có chỉ mục là quét 23k dòng mỗi lần mở.
CREATE INDEX IF NOT EXISTS leads_project_ten_idx ON leads (project_id, lower(trim(name)));
