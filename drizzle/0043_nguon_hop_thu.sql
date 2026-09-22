-- 21/09/2026 — TÁCH 2 LUỒNG ĐƠN LÊN NHANH: telesale (trang khách) vs sale (hộp thư).
-- Đơn bấm trong khung chat đi `source_inbox`; đơn bấm ở trang khách giữ `source_default`.
-- Bỏ trống = hai luồng chung một nguồn như trước (không đổi hành vi cho tới khi khai).
ALTER TABLE nhanh_settings ADD COLUMN IF NOT EXISTS source_inbox text;
ALTER TABLE nhanh_settings ADD COLUMN IF NOT EXISTS source_inbox_id integer;
