-- SIMI SO HÌNH (09/11/2026): đặc điểm bao bì đọc từ ảnh sản phẩm trên Nhanh, để lọc ứng viên khi nhân viên gửi ảnh.
CREATE TABLE IF NOT EXISTS sp_anh_mo_ta (
  business_id text NOT NULL,
  nhanh_id integer NOT NULL,
  url text NOT NULL,
  mo_ta text,
  so_lan_loi integer NOT NULL DEFAULT 0,
  cap_nhat_luc timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, nhanh_id)
);
