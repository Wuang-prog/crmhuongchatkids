-- 14/09/2026 — yêu cầu chị Hương + chị QL: gắn thẻ lead, lọc đơn theo ngày xác nhận.

-- Thẻ khách trên lead — cùng bộ nhãn với hội thoại (lib/nhan-khach.ts).
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "nhan" text[];
-- Lọc "lead có thẻ X" trên hàng chục nghìn dòng: chỉ số GIN cho toán tử @>.
CREATE INDEX IF NOT EXISTS "leads_nhan_gin_idx" ON "leads" USING gin ("nhan") WHERE "nhan" IS NOT NULL;

-- Ngày xác nhận đơn = lần đầu rời cho_xac_nhan; ghi từ nay, đơn cũ để trống (không đoán ngược).
ALTER TABLE "shipping_orders" ADD COLUMN IF NOT EXISTS "confirmed_at" timestamp with time zone;
CREATE INDEX IF NOT EXISTS "shipping_orders_confirmed_idx" ON "shipping_orders" ("project_id", "confirmed_at") WHERE "confirmed_at" IS NOT NULL;
