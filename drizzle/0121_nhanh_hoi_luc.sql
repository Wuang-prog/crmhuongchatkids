-- ĐỒNG BỘ TRẠNG THÁI XOAY VÒNG (25/11/2026 — chủ: đơn cũ "Đã xác nhận" không cập nhật). Cron trước chỉ hỏi
-- 500 đơn MỚI NHẤT trong 60 ngày → đơn cũ hơn / vượt 500 không bao giờ được hỏi lại. Ghi lần cuối hỏi Nhanh
-- để mỗi lượt hỏi đơn lâu chưa hỏi nhất trước (lib/nhanh-order-status.ts dongBoTrangThaiDon).
ALTER TABLE shipping_orders ADD COLUMN IF NOT EXISTS nhanh_hoi_luc timestamptz;
