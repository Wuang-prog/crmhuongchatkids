-- 04/10/2026 — NHIỆM VỤ THEO SẢN PHẨM (chủ: "mục chỉ tiêu thêm sản phẩm, chọn theo danh sách
-- sản phẩm trên CRM và số lượng"). Mã SP = nhanh_id trong danh mục cửa hàng của job; giữ
-- tên lúc đặt để hiển thị kể cả khi mã bị ẩn khỏi danh mục sau này.
ALTER TABLE nhiem_vu_thuong DROP CONSTRAINT IF EXISTS nhiem_vu_thuong_chi_tieu_check;
ALTER TABLE nhiem_vu_thuong ADD CONSTRAINT nhiem_vu_thuong_chi_tieu_check
  CHECK (chi_tieu IN ('doanh_thu', 'so_don', 'khach_lam', 'san_pham', 'tay'));
ALTER TABLE nhiem_vu_thuong ADD COLUMN IF NOT EXISTS san_pham_id integer;
ALTER TABLE nhiem_vu_thuong ADD COLUMN IF NOT EXISTS san_pham_ten text;
