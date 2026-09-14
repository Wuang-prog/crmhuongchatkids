-- 08/09/2026 — ĐO ĐÚNG "KHÁCH ĐANG CHỜ".
-- Màn hộp thư đang đếm bằng unread_count của Facebook và gắn nhãn "chưa trả lời".
-- Đo thật trên 260 hội thoại đã có nội dung: 249 cái (96%) mang nhãn chưa đọc nhưng
-- TIN CUỐI LÀ CỦA SHOP — tức đã trả lời rồi. unread_count chỉ nói page chưa bấm ĐÃ ĐỌC
-- trong Business Suite. Cột dưới lưu đúng thứ cần biết: ai nói câu cuối.
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "tin_cuoi_tu_khach" boolean;

-- Chỉ số một phía: chỉ những hội thoại KHÁCH đang chờ mới cần lọc nhanh.
CREATE INDEX IF NOT EXISTS "conversations_dang_cho_idx" ON "conversations" ("project_id", "tin_cuoi_at") WHERE "tin_cuoi_tu_khach";

-- Điền ngay cho những hội thoại ĐÃ CÓ tin trong CSDL (không phải đợi kéo lại).
UPDATE "conversations" c SET "tin_cuoi_tu_khach" = t.tu_khach
FROM (
  SELECT DISTINCT ON (conversation_id) conversation_id, tu_khach
  FROM "conversation_messages" ORDER BY conversation_id, gui_luc DESC
) t WHERE t.conversation_id = c.id AND c."tin_cuoi_tu_khach" IS NULL;
