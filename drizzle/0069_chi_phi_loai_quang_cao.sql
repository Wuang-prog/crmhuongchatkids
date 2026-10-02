-- 02/10/2026 — LOẠI CHI PHÍ QUẢNG CÁO THEO KÊNH (chủ: "thêm loại chi phí: quảng cáo meta/
-- facebook, quảng cáo shopee, quảng cáo tiktok, quảng cáo web"). Mở ràng buộc CHECK của
-- chi_phi.loai thêm 4 giá trị; giá trị cũ giữ nguyên ('ads' = quảng cáo khác).
ALTER TABLE chi_phi DROP CONSTRAINT IF EXISTS chi_phi_loai_check;
ALTER TABLE chi_phi ADD CONSTRAINT chi_phi_loai_check CHECK (loai IN (
  'ads_meta', 'ads_shopee', 'ads_tiktok', 'ads_web',
  'ads', 'kol', 'van_phong_pham', 'tien_nha', 'dien_nuoc', 'khac'
));
