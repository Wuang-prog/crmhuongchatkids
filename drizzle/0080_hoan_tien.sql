-- 10/10/2026 — HOÀN TIỀN (chủ: "Hãy làm cho tôi Hoàn tiền trên tab vận hành"). Sale / telesale /
-- resale / CSKH gửi yêu cầu: STT đơn hàng, nội dung, sản phẩm hoàn (số lượng), tổng tiền, lý do.
-- Quy trình: Sale gửi → KHO xác nhận đã nhận hàng hoàn (bỏ qua nếu chỉ hoàn tiền, không có hàng)
-- → KẾ TOÁN xác nhận → ADMIN chi trả (chờ chi trả / đã chi trả). Bước nào cũng từ chối được.
-- Code: lib/hoan-tien.ts, app/(app)/hoan-tien.
CREATE TABLE IF NOT EXISTS hoan_tien (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  -- STT / mã đơn người gửi nhập (mã đơn Nhanh); nối được với đơn trong CRM thì lưu thêm id
  ma_don text NOT NULL,
  shipping_order_id integer REFERENCES shipping_orders(id),
  lead_id integer REFERENCES leads(id),
  khach_ten text,
  khach_sdt text,
  noi_dung text NOT NULL,
  -- [{ten, ma, sl}] — rỗng = chỉ hoàn tiền, không có hàng hoàn
  san_pham jsonb NOT NULL DEFAULT '[]'::jsonb,
  co_hang_hoan boolean NOT NULL DEFAULT false,
  tong_tien bigint NOT NULL,
  ly_do text NOT NULL,
  -- 'cho_kho' | 'cho_ke_toan' | 'cho_chi_tra' | 'da_chi_tra' | 'tu_choi' | 'huy'
  trang_thai text NOT NULL,
  tao_boi integer NOT NULL REFERENCES users(id),
  tao_luc timestamptz NOT NULL DEFAULT now(),
  kho_boi integer REFERENCES users(id),
  kho_luc timestamptz,
  kho_ghi_chu text,
  ke_toan_boi integer REFERENCES users(id),
  ke_toan_luc timestamptz,
  ke_toan_ghi_chu text,
  chi_boi integer REFERENCES users(id),
  chi_luc timestamptz,
  chi_ghi_chu text,
  -- Từ chối: ai, lúc nào, ở bước nào, vì sao
  tu_choi_boi integer REFERENCES users(id),
  tu_choi_luc timestamptz,
  tu_choi_buoc text,
  tu_choi_ly_do text
);
CREATE INDEX IF NOT EXISTS hoan_tien_project_idx ON hoan_tien (project_id, trang_thai, tao_luc DESC);
