-- GÁN UPSALE TAY (16/11/2026 — chủ: tab Upsale website, "admin có thể tự gán doanh thu upsale đó cho nhân viên CSKH, Resale").
-- Admin gán người + số tiền upsale của một đơn: ghi ai gán, lúc nào. Đơn đã gán tay thì sửa đơn KHÔNG tính lại upsale theo dòng.
ALTER TABLE shipping_orders ADD COLUMN IF NOT EXISTS upsale_gan_boi integer;
ALTER TABLE shipping_orders ADD COLUMN IF NOT EXISTS upsale_gan_luc timestamptz;
