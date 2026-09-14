-- 04/09/2026 — KÉO LỊCH SỬ HỘP THƯ FACEBOOK.
-- Cron cũ chỉ hỏi N hội thoại mới nhất mỗi phút nên CRM mãi chỉ có phần ngọn (306 hội
-- thoại trong khi page có hơn 100.000). Ba cột dưới cho tiến trình nền lật dần về quá
-- khứ và NHỚ được đang lật tới đâu giữa hai lần chạy.
ALTER TABLE "channel_accounts" ADD COLUMN IF NOT EXISTS "backfill_cursor" text;
ALTER TABLE "channel_accounts" ADD COLUMN IF NOT EXISTS "backfill_xong" boolean DEFAULT false NOT NULL;
ALTER TABLE "channel_accounts" ADD COLUMN IF NOT EXISTS "backfill_da_quet" integer DEFAULT 0 NOT NULL;

-- Danh sách hộp thư lọc "chưa trả lời" và tìm theo tên khách trên vài chục nghìn dòng.
CREATE INDEX IF NOT EXISTS "conversations_chua_doc_idx" ON "conversations" ("project_id", "so_tin_chua_doc") WHERE "so_tin_chua_doc" > 0;
