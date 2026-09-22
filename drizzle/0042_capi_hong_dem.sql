-- 21/09/2026 — ĐẾM LẦN BẮN "Lead" HỎNG để không nghẽn hàng đợi CAPI.
-- Trước đây bắn hỏng thì không ghi gì → cron lấy lại đúng 30 hội thoại đó mãi; đo được
-- 0 event gửi thành công suốt 6 ngày trong khi 74 hội thoại xếp hàng.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS nhan_capi_hong integer;
