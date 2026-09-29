-- 30/09/2026 — NHANH RIÊNG CHO TỪNG DỰ ÁN (chủ: "tích hợp phần mềm Nhanh riêng biệt cho dự án
-- HC COS"). Trước đây cả CRM chỉ có MỘT cửa hàng Nhanh (của HCMAB, biến môi trường).
--
-- 1) Danh mục sản phẩm theo CỬA HÀNG: business_id '' = cửa hàng chung (HCMAB/HC3DO đang
--    dùng), khác rỗng = businessId của cửa hàng riêng. Cùng một mã nhanh_id ở 2 cửa hàng là
--    2 sản phẩm khác nhau → khoá duy nhất (business_id, nhanh_id).
ALTER TABLE nhanh_products ADD COLUMN IF NOT EXISTS business_id text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS nhanh_products_cua_hang_uniq ON nhanh_products (business_id, nhanh_id);
DROP INDEX IF EXISTS nhanh_products_nhanh_id_uniq;

-- 2) Mặc định lên đơn cho cửa hàng riêng (ID nguồn / NV / kho là của TỪNG cửa hàng — ID của
--    HCMAB như TLsale 31, NV 3666391, kho 216221 không dùng được ở cửa hàng khác) + hạn token
--    (Nhanh cấp token 1 năm, không có refresh — phải nhắc kết nối lại).
ALTER TABLE nhanh_settings ADD COLUMN IF NOT EXISTS source_default_id integer;
ALTER TABLE nhanh_settings ADD COLUMN IF NOT EXISTS nhanh_token_het_han timestamptz;
