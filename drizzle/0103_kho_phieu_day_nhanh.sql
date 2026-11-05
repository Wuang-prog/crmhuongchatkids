-- ĐẨY PHIẾU NHẬP CRM SANG NHANH (05/11/2026). Trạng thái: chua → dang_day → da_day | loi (Nhanh từ chối, đẩy lại được) | chua_ro (mạng lỗi, phải kiểm tra trên Nhanh).
ALTER TABLE kho_phieu_nhap ADD COLUMN IF NOT EXISTS nhanh_trang_thai text NOT NULL DEFAULT 'chua';
ALTER TABLE kho_phieu_nhap ADD COLUMN IF NOT EXISTS nhanh_bill_id bigint;
ALTER TABLE kho_phieu_nhap ADD COLUMN IF NOT EXISTS nhanh_loi text;
ALTER TABLE kho_phieu_nhap ADD COLUMN IF NOT EXISTS nhanh_luc timestamptz;
ALTER TABLE kho_phieu_nhap ADD COLUMN IF NOT EXISTS nhanh_boi integer REFERENCES users(id);
