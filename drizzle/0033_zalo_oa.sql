-- 08/09/2026 — ZALO OA VÀO CHUNG HỘP THƯ VỚI FACEBOOK.
-- Facebook cho token page sống 60 ngày nên một ô là đủ. Zalo thì access_token chỉ sống
-- 1 GIỜ, kèm refresh_token sống 3 tháng — không tự làm mới là OA rụng sau đúng 60 phút
-- mà không lỗi nào báo ra. Và mỗi lần làm mới, Zalo trả refresh_token MỚI rồi huỷ cái
-- cũ, nên phải ghi đè cả hai ô.
ALTER TABLE "channel_accounts" ADD COLUMN IF NOT EXISTS "refresh_cipher" text;
ALTER TABLE "channel_accounts" ADD COLUMN IF NOT EXISTS "token_het_han" timestamp with time zone;
