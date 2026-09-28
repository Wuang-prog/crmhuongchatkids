-- 28/09/2026 — THÔNG BÁO ĐẨY (chủ: "làm thành app trên Màn hình chính thì có nhận được
-- thông báo không" → làm cả 5 loại: tin nhắn mới, được chia khách, việc chăm hôm nay, hẹn
-- gọi tới giờ, đơn hoàn/huỷ). Web Push chuẩn (iPhone 16.4+ từ Màn hình chính, Android).

-- Mỗi thiết bị bật thông báo = một dòng (một người có thể nhiều máy).
CREATE TABLE IF NOT EXISTS push_dang_ky (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  thiet_bi text,
  created_at timestamptz NOT NULL DEFAULT now(),
  gui_ok_luc timestamptz,
  loi_lien_tiep integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS push_dang_ky_user_idx ON push_dang_ky (user_id);

-- Người dùng tự tắt/bật từng loại (không có dòng = bật hết).
CREATE TABLE IF NOT EXISTS thong_bao_cai_dat (
  user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tin_moi boolean NOT NULL DEFAULT true,
  chia_khach boolean NOT NULL DEFAULT true,
  viec_hom_nay boolean NOT NULL DEFAULT true,
  hen_goi boolean NOT NULL DEFAULT true,
  don_hoan boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Mốc quét của cron (mỗi loại một mốc) + khoá chống gửi trùng.
CREATE TABLE IF NOT EXISTS thong_bao_moc (
  khoa text PRIMARY KEY,
  luc timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS thong_bao_da_gui (
  khoa text PRIMARY KEY,
  luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS thong_bao_da_gui_luc_idx ON thong_bao_da_gui (luc);
