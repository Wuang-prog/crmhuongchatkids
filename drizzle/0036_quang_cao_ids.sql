-- 14/09/2026 — PHỄU ADS → HỘI THOẠI → LEAD.
-- Pancake trả `ad_ids` cho hội thoại bắt nguồn từ quảng cáo — mắt xích còn thiếu để nối
-- tiền quảng cáo với hội thoại rồi với lead/đơn. Không có cột này thì chỉ đếm được
-- "800 hội thoại/ngày", không biết camp nào đẻ ra cái nào.
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "quang_cao_ids" text[];
CREATE INDEX IF NOT EXISTS "conversations_quang_cao_gin_idx" ON "conversations" USING gin ("quang_cao_ids") WHERE "quang_cao_ids" IS NOT NULL;
