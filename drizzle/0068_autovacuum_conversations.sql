-- 01/10/2026 — TĂNG TỐC HỘP THƯ. `conversations` (302k dòng) bị cập nhật ~1 triệu lần (đồng
-- bộ Pancake) nhưng autovacuum mặc định chỉ chạy khi 20% dòng "chết" → 9 ngày không vacuum,
-- 54k dòng chết, bản đồ hiển thị cũ → đếm chưa đọc / chưa phân (mở Hộp thư) phải đọc lại
-- 172k dòng heap: 109 ms mỗi lần. Hạ ngưỡng xuống 2% cho riêng bảng này.
ALTER TABLE conversations SET (
  autovacuum_vacuum_scale_factor = 0.02,
  autovacuum_analyze_scale_factor = 0.02,
  autovacuum_vacuum_insert_scale_factor = 0.02
);
