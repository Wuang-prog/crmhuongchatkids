-- GIÁ VỐN BÌNH QUÂN (05/11/2026 — chủ: "Đơn giá xuất kho là đơn giá vốn, theo phương pháp trung bình: tổng giá trị thực tế / tổng số lượng").
-- Gồm tồn đầu có giá trị + phiếu nhập CRM có đơn giá. Phiếu trước ngày tồn đầu của mã đã nằm trong tồn đầu nên không tính lại.
-- Dòng chưa có tiền (chỉ nhập số lượng) không tính vào cả tử lẫn mẫu. `tu` = ngày bắt đầu áp dụng: đơn trước ngày này giữ giá vốn cũ.
CREATE OR REPLACE VIEW kho_gia_von_bq AS
WITH dong AS (
  SELECT t.khoa, t.nhanh_product_id AS nhanh_id, t.ngay, t.sl::numeric AS sl, t.gia_tri::numeric AS gia_tri
  FROM kho_ton_dau t
  WHERE t.sl > 0 AND t.gia_tri > 0
  UNION ALL
  SELECT f.khoa, d.nhanh_product_id, f.ngay, d.sl::numeric, d.gia_tri::numeric
  FROM kho_phieu_nhap_dong d
  JOIN kho_phieu_nhap f ON f.id = d.phieu_id
  LEFT JOIN kho_ton_dau t ON t.khoa = f.khoa AND t.nhanh_product_id = d.nhanh_product_id
  WHERE d.don_gia > 0 AND (t.ngay IS NULL OR f.ngay >= t.ngay)
)
SELECT khoa, nhanh_id, round(sum(gia_tri) / sum(sl)) AS gia, min(ngay) AS tu, sum(sl) AS sl, sum(gia_tri) AS gia_tri
FROM dong
GROUP BY khoa, nhanh_id
HAVING sum(sl) > 0 AND sum(gia_tri) > 0;
