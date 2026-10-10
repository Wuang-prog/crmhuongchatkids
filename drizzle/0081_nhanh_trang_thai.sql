-- 10/10/2026 — TÌNH TRẠNG ĐƠN KHỚP NHANH (chủ: "tình trạng đơn hàng vẫn đang chưa khớp với dữ liệu trên
-- nhanh"). CRM gộp 18 mã trạng thái Nhanh vào 6 nhóm `status`; lưu thêm MÃ GỐC để màn Tình trạng
-- đơn hiện đúng chữ Nhanh và để biết đơn "Thất bại / Đang chuyển hoàn" còn phải hỏi lại.
-- Điền sẵn từ bản Nhanh đã lưu (info.status của dòng v3); lượt đồng bộ sau sửa cho đúng.
ALTER TABLE shipping_orders ADD COLUMN IF NOT EXISTS nhanh_trang_thai integer;
UPDATE shipping_orders
SET nhanh_trang_thai = (raw_response->'info'->>'status')::int
WHERE nhanh_trang_thai IS NULL AND (raw_response->'info'->>'status') ~ '^[0-9]+$';
