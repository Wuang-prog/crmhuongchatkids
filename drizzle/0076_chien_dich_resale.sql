-- 08/10/2026 — CHIẾN DỊCH RESALE (chủ: "làm cho tôi trong CRM, chiến dịch Resale"). Lọc nhóm khách
-- đã mua → mẫu tin tự điền tên / sản phẩm → chia sale → sale liên hệ từng khách (Zalo / gọi /
-- page khi còn cửa sổ 24h) và ghi kết quả → CRM tự đo khách mua lại sau ngày bắt đầu.
-- Không gửi hàng loạt tự động: page chỉ nhắn được trong 24h kể từ tin cuối của khách, job chưa
-- nối Zalo OA (ZNS). Code: lib/chien-dich-resale.ts, app/(app)/chien-dich.
CREATE TABLE IF NOT EXISTS resale_chien_dich (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  ten text NOT NULL,
  mau_tin text NOT NULL,
  -- Bộ lọc đã dùng để chọn khách (lưu để xem lại)
  loc jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- 'dang_chay' | 'da_dong'
  trang_thai text NOT NULL DEFAULT 'dang_chay',
  tao_boi integer REFERENCES users(id),
  bat_dau timestamptz NOT NULL DEFAULT now(),
  dong_luc timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS resale_chien_dich_project_idx ON resale_chien_dich (project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS resale_chien_dich_khach (
  id serial PRIMARY KEY,
  chien_dich_id integer NOT NULL REFERENCES resale_chien_dich(id) ON DELETE CASCADE,
  lead_id integer NOT NULL REFERENCES leads(id),
  -- 9 số cuối SĐT — đo "đã mua lại" theo khách (mọi hồ sơ cùng số trong job)
  sdt9 text NOT NULL,
  ten text NOT NULL,
  phone text NOT NULL,
  san_pham text,
  mua_cuoi timestamptz,
  so_don integer NOT NULL DEFAULT 0,
  tong_mua bigint NOT NULL DEFAULT 0,
  -- Tin đã điền sẵn {ten} {san_pham} {so_ngay}; {nguoi_gui} điền lúc hiện
  noi_dung text NOT NULL,
  phu_trach integer REFERENCES users(id),
  -- 'chua_lien_he' | 'da_nhan' | 'da_goi' | 'tra_loi' | 'hen_lai' | 'tu_choi' | 'khong_lien_lac'
  trang_thai text NOT NULL DEFAULT 'chua_lien_he',
  -- 'zalo' | 'page' | 'goi' (kênh liên hệ gần nhất)
  kenh text,
  lien_he_luc timestamptz,
  lien_he_boi integer REFERENCES users(id),
  ghi_chu text,
  UNIQUE (chien_dich_id, lead_id)
);
CREATE INDEX IF NOT EXISTS resale_cdk_phu_trach_idx ON resale_chien_dich_khach (phu_trach, chien_dich_id);

-- Khách TỪ CHỐI nhận tin chào bán — mọi chiến dịch sau tự loại.
CREATE TABLE IF NOT EXISTS khach_tu_choi_tin (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  sdt9 text NOT NULL,
  ly_do text,
  boi integer REFERENCES users(id),
  luc timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, sdt9)
);
