-- 30/10/2026 — GIÁ VỐN ADMIN CHỈNH TAY (chủ: "cho phép tk admin điều chỉnh phần giá vốn; giá vốn chỉ tài khoản
-- admin được thấy"). Nhanh không lưu giá nhập đáng tin (nhiều mã avgCost ≈ giá bán) → admin sửa ở tab Kho.
-- Theo CỬA HÀNG Nhanh (business_id như nhanh_products: '' = cửa hàng chung HCMAB + HC3DO) + mã SP Nhanh.
-- Có dòng ở đây → thắng giá vốn Nhanh ở tab Kho (giá trị tồn) và lợi nhuận Shopee. Xoá dòng = về giá Nhanh.
-- lib/gia-von.ts, kho/actions.ts suaGiaVon. Mọi lần sửa ghi admin_audit (giá cũ → mới).
CREATE TABLE IF NOT EXISTS gia_von_sua (
  business_id text NOT NULL,
  nhanh_id integer NOT NULL,
  gia_von bigint NOT NULL CHECK (gia_von >= 0),
  updated_by integer REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, nhanh_id)
);
