-- 14/09/2026 — NỐI PAGE QUA PANCAKE thay cho API Facebook trực tiếp (sếp quyết).
-- App Facebook ở chế độ Phát triển nên sale không tự nối được page. Pancake gom sẵn
-- Facebook/Instagram/Zalo/TikTok, ai cũng có tài khoản — dán token là nối.

-- Nền tảng Pancake gom mà CRM chưa có tên riêng (TikTok, WhatsApp, Telegram, Shopee…).
ALTER TYPE "kenh_chat" ADD VALUE IF NOT EXISTS 'khac';

-- Đường CRM nói chuyện với nền tảng: gọi thẳng API, hay qua Pancake.
DO $$ BEGIN CREATE TYPE "nha_cung_cap_kenh" AS ENUM ('truc_tiep', 'pancake'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE "channel_accounts" ADD COLUMN IF NOT EXISTS "nha_cung_cap" "nha_cung_cap_kenh" DEFAULT 'truc_tiep' NOT NULL;
ALTER TABLE "channel_accounts" ADD COLUMN IF NOT EXISTS "nen_tang" text;

-- Pancake chỉ giữ tin 7 NGÀY → CRM phải chủ động kéo đủ tin trước hạn và giữ lâu dài.
-- tin_dong_bo_luc = mốc tin_cuoi_at đã kéo đủ tới đó; so_tin_nen_tang = message_count nền tảng báo.
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "tin_dong_bo_luc" timestamp with time zone;
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "so_tin_nen_tang" integer;

-- Cron chọn hội thoại còn thiếu tin, cũ nhất trước — cần chỉ số để không quét cả bảng mỗi phút.
CREATE INDEX IF NOT EXISTS "conversations_con_thieu_tin_idx" ON "conversations" ("channel_account_id", "tin_cuoi_at") WHERE "tin_dong_bo_luc" IS NULL OR "tin_cuoi_at" > "tin_dong_bo_luc";
