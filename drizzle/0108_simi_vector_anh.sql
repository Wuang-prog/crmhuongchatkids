-- SIMI SO HÌNH KHÔNG TỐN TOKEN (09/11/2026): vector ảnh do mô hình mở trên VPS tính. Cột mo_ta cũ (Haiku đọc) không còn dùng.
ALTER TABLE sp_anh_mo_ta ADD COLUMN IF NOT EXISTS vector real[];
ALTER TABLE kho_kien_thuc_anh ADD COLUMN IF NOT EXISTS vector real[];
UPDATE sp_anh_mo_ta SET so_lan_loi = 0;
UPDATE kho_kien_thuc_anh SET so_lan_loi = 0;
