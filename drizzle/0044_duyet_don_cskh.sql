-- 21/09/2026 — CSKH LÊN ĐƠN: nguồn riêng + phải qua DUYỆT trước khi bắn thật lên Nhanh.
--
-- Chủ: "đơn telesale bắn lên có mã TLsale còn cskh bắn lên phải đặt mã khác" và "trước
-- khi bắn đơn thật cần thông báo quản trị để check xem chuẩn chưa mới cho sale làm".

-- 1) Nguồn đơn của CSKH (role resale) + công tắc duyệt, theo từng job.
ALTER TABLE nhanh_settings ADD COLUMN IF NOT EXISTS source_cskh text NOT NULL DEFAULT 'CSKH';
ALTER TABLE nhanh_settings ADD COLUMN IF NOT EXISTS source_cskh_id integer NOT NULL DEFAULT 9;
ALTER TABLE nhanh_settings ADD COLUMN IF NOT EXISTS duyet_don_cskh boolean NOT NULL DEFAULT true;

-- 2) Hàng đợi đơn chờ duyệt.
DO $$ BEGIN
  CREATE TYPE trang_thai_duyet_don AS ENUM ('cho', 'duyet', 'tu_choi');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS don_cho_duyet (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  lead_id integer NOT NULL REFERENCES leads(id),
  nguoi_tao integer NOT NULL REFERENCES users(id),
  trang_thai trang_thai_duyet_don NOT NULL DEFAULT 'cho',
  khach_ten text NOT NULL,
  khach_sdt text NOT NULL,
  khach_dia_chi text,
  cod bigint,
  san_pham text,
  nguon_don text,
  payload jsonb NOT NULL,
  nguoi_duyet integer REFERENCES users(id),
  duyet_luc timestamptz,
  ly_do text,
  shipping_order_id integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS don_cho_duyet_cho_idx
  ON don_cho_duyet (project_id, created_at) WHERE trang_thai = 'cho';
CREATE INDEX IF NOT EXISTS don_cho_duyet_lead_idx ON don_cho_duyet (lead_id);
