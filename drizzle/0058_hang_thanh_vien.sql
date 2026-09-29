-- 29/09/2026 — HẠNG THÀNH VIÊN theo tổng đã mua (chủ: Silver 5–50tr giảm 5%, Gold 50–100tr
-- giảm 10%, Diamond từ 100tr giảm 12%). Cột này là TỔNG TIỀN các đơn Nhanh ĐÃ GIAO của mọi
-- hồ sơ CÙNG SĐT trong job — tính lại mỗi đêm (cron tinh-hang-khach) + ngay khi đơn đổi
-- trạng thái. Hạng suy ra từ cột ở lib/hang-thanh-vien.ts (ngưỡng đổi ở một chỗ).
ALTER TABLE leads ADD COLUMN IF NOT EXISTS tong_mua bigint NOT NULL DEFAULT 0;
