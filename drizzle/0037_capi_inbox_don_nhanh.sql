-- 15/09/2026 — HAI MỐC "ĐÃ BÁO META" MỚI.
-- shipping_orders.capi_sent_at: đơn kéo từ Nhanh thành công được bắn Purchase (có value) —
--   Ads Manager HCK đang hiện 157 lượt mua · 0₫ vì đơn lên ở Nhanh, không qua CRM.
-- conversations.capi_lead_at: hội thoại inbox có SĐT → gắn lead → bắn "Lead" kèm PSID.
ALTER TABLE "shipping_orders" ADD COLUMN IF NOT EXISTS "capi_sent_at" timestamptz;
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "capi_lead_at" timestamptz;
CREATE INDEX IF NOT EXISTS "shipping_orders_capi_cho_idx" ON "shipping_orders" ("project_id", "created_at")
  WHERE "capi_sent_at" IS NULL AND "nhanh_order_id" IS NOT NULL AND "created_by" IS NULL;
CREATE INDEX IF NOT EXISTS "conversations_capi_lead_cho_idx" ON "conversations" ("project_id", "tin_cuoi_at")
  WHERE "capi_lead_at" IS NULL AND "lead_id" IS NOT NULL;
