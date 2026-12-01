-- Admin viết thông báo gửi nhân viên (01/12/2026): đẩy về máy + dải ghim đầu CRM trong vài phút kể từ lúc người nhận mở CRM.
CREATE TABLE IF NOT EXISTS thong_bao_admin (
  id serial PRIMARY KEY,
  tieu_de text NOT NULL,
  noi_dung text NOT NULL,
  phut_hien integer NOT NULL DEFAULT 5,
  nguoi_gui integer NOT NULL REFERENCES users(id),
  so_may integer NOT NULL DEFAULT 0,
  tao_luc timestamptz NOT NULL DEFAULT now(),
  het_han timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS thong_bao_admin_nhan (
  thong_bao_id integer NOT NULL REFERENCES thong_bao_admin(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  xem_luc timestamptz,
  dong_luc timestamptz,
  PRIMARY KEY (thong_bao_id, user_id)
);
CREATE INDEX IF NOT EXISTS thong_bao_admin_nhan_cho_idx ON thong_bao_admin_nhan (user_id) WHERE dong_luc IS NULL;
