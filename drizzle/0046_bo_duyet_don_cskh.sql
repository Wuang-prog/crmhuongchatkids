-- 21/09/2026 — BỎ CỔNG DUYỆT ĐƠN CSKH (chủ: "hãy bỏ phần duyệt đơn CSKH").
-- CSKH lên đơn bắn thẳng sang Nhanh như telesale; việc tách hai đội vẫn giữ nguyên ở
-- NGUỒN ĐƠN (nhanh_settings.source_cskh / source_cskh_id), không đụng tới.
--
-- ĐÃ CHẠY 21/09/2026. Lúc dọn còn 1 đơn THẬT của Thuỷ Tiên kẹt trong hàng chờ (id 3,
-- lead 4021, COD 2.701.600đ) chưa hề sang Nhanh — script dọn có chốt chặn nên dừng lại
-- thay vì xoá mất. Đơn đó được đẩy thẳng sang Nhanh trước (vận đơn 851891364, đứng tên
-- người lập để doanh số + nguồn CSKH về đúng chị ấy), rồi mới xoá bảng.
--
-- Bản lưu trữ: /srv/backups/don_cho_duyet_truoc_khi_xoa.sql trên VPS.
DROP TABLE IF EXISTS don_cho_duyet;
DROP TYPE IF EXISTS trang_thai_duyet_don;
ALTER TABLE nhanh_settings DROP COLUMN IF EXISTS duyet_don_cskh;
