-- 04/10/2026 — TAB THƯỞNG (chủ: "thưởng cho từng sale nếu làm tốt, quy ra điểm 100k = 100
-- điểm, có lý do; admin đặt nhiệm vụ + điểm thưởng; người khác xem điểm và nhiệm vụ").
-- 1 điểm = 1.000₫ (lib/thuong.ts). Theo JOB như mọi sổ khác.

CREATE TABLE IF NOT EXISTS nhiem_vu_thuong (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  ten text NOT NULL,
  mo_ta text,
  diem integer NOT NULL CHECK (diem > 0 AND diem <= 100000000),
  -- Chỉ tiêu tự đo: doanh thu (₫) / số đơn / số khách làm việc; 'tay' = admin tự xác nhận.
  chi_tieu text NOT NULL CHECK (chi_tieu IN ('doanh_thu', 'so_don', 'khach_lam', 'tay')),
  muc_tieu bigint CHECK (muc_tieu IS NULL OR muc_tieu > 0),
  -- Kỳ lặp: mỗi ngày / tuần / tháng, hoặc một khoảng ngày cố định.
  ky text NOT NULL CHECK (ky IN ('ngay', 'tuan', 'thang', 'khoang')),
  tu_ngay date,
  den_ngay date,
  -- Ai được nhận: 'tat_ca' đội bán / 'sale' Telesale + Sale page / 'cham' CSKH + Resale / 'chon' danh sách.
  ap_dung text NOT NULL DEFAULT 'tat_ca' CHECK (ap_dung IN ('tat_ca', 'sale', 'cham', 'chon')),
  user_ids integer[] NOT NULL DEFAULT '{}',
  dang_chay boolean NOT NULL DEFAULT true,
  created_by integer NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nhiem_vu_thuong_job_idx ON nhiem_vu_thuong (project_id, dang_chay);

CREATE TABLE IF NOT EXISTS diem_thuong (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  user_id integer NOT NULL REFERENCES users(id),
  diem integer NOT NULL CHECK (diem > 0 AND diem <= 100000000),
  ly_do text NOT NULL,
  -- Thưởng do hoàn thành nhiệm vụ: nhiệm vụ + kỳ ("2026-10-04" / "2026-W40" / "2026-10" / "khoang").
  nhiem_vu_id integer REFERENCES nhiem_vu_thuong(id) ON DELETE SET NULL,
  ky_key text,
  created_by integer NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS diem_thuong_nguoi_idx ON diem_thuong (project_id, user_id, created_at DESC);
-- Một nhiệm vụ chỉ trao MỘT lần cho một người trong một kỳ (bấm đúp không thưởng đôi).
CREATE UNIQUE INDEX IF NOT EXISTS diem_thuong_nv_ky_uniq ON diem_thuong (nhiem_vu_id, user_id, ky_key)
  WHERE nhiem_vu_id IS NOT NULL;
