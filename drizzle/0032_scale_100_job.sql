-- 08/09/2026 — CHUẨN BỊ CHO 100 JOB.
-- Cron import đơn Nhanh lặp tuần tự qua MỌI job, mỗi job quét tới 30 ngày đơn. Với 100
-- job là chắc chắn quá giờ, và job cuối danh sách không bao giờ tới lượt mà chẳng có
-- lỗi nào báo ra. Mốc dưới cho phép xoay vòng: mỗi lượt chỉ nhận vài job lâu nhất.
ALTER TABLE "nhanh_settings" ADD COLUMN IF NOT EXISTS "last_import_at" timestamp with time zone;

-- Cron hộp thư cũng xoay vòng theo synced_at — cần chỉ số để sắp 100+ page cho nhanh.
CREATE INDEX IF NOT EXISTS "channel_accounts_synced_idx" ON "channel_accounts" ("synced_at") WHERE "active";
