-- 02/11/2026 — KHO CRM: NHẬN HÀNG HOÀN CÓ KIỂM (chủ duyệt đề xuất: hàng hoàn về KHÔNG tự cộng — kho bấm
-- "Nhận hàng" mới cộng; tách hàng tốt / lỗi / thiếu). Mỗi dòng = 1 sản phẩm của 1 đơn đã nhận:
--   sl_tra   = số trên đơn (phải về)
--   sl_nhap  = nhập lại kho (cộng vào tồn có thể bán — ghi kho_nhap loai 'hoan')
--   sl_loi   = hàng lỗi / hỏng (KHÔNG cộng tồn; theo dõi để xuất huỷ / trả NCC)
--   sl_thieu = thiếu / mất (= sl_tra − nhập − lỗi; để đòi bên vận chuyển)
-- Chỉ đơn trong sổ xuất kho (kho_don_giao, không "trước mốc"). lib/kho-hoan.ts, kho/actions.ts nhanHangHoan.
CREATE TABLE IF NOT EXISTS kho_nhan_hoan (
  id serial PRIMARY KEY,
  khoa text NOT NULL,
  nguon text NOT NULL,
  don_id integer NOT NULL,
  nhanh_product_id integer NOT NULL,
  sl_tra integer NOT NULL,
  sl_nhap integer NOT NULL DEFAULT 0 CHECK (sl_nhap >= 0),
  sl_loi integer NOT NULL DEFAULT 0 CHECK (sl_loi >= 0),
  sl_thieu integer NOT NULL DEFAULT 0 CHECK (sl_thieu >= 0),
  ghi_chu text,
  boi integer REFERENCES users(id) ON DELETE SET NULL,
  luc timestamptz NOT NULL DEFAULT now(),
  UNIQUE (khoa, nguon, don_id, nhanh_product_id)
);
CREATE INDEX IF NOT EXISTS kho_nhan_hoan_khoa_luc ON kho_nhan_hoan (khoa, luc DESC);
