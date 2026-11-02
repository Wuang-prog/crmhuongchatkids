-- 02/11/2026 — BẢNG LƯƠNG (chủ: "Hãy làm phần lương cho tôi như sau: 1/ … 12/"). lib/luong.ts, trang /luong.
-- luong_nhan_su: mỗi người một công thức (cong_thuc = mảng thành phần, xem lib/luong-thuan.ts). Không bắt buộc có
-- tài khoản CRM (content / media / care sàn…); có user_id thì tự lấy doanh thu của tài khoản đó.
-- luong_thang: số nhập tay / sửa đè theo tháng (số bài content, lợi nhuận TLS, thưởng / trừ khác…).
CREATE TABLE IF NOT EXISTS luong_nhan_su (
  id serial PRIMARY KEY,
  ten text NOT NULL,
  vi_tri text NOT NULL DEFAULT '',
  user_id integer REFERENCES users(id) ON DELETE SET NULL,
  project_ids integer[] NOT NULL DEFAULT '{1,2}',
  cong_thuc jsonb NOT NULL DEFAULT '[]',
  thu_tu integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  ghi_chu text,
  updated_by integer REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS luong_thang (
  nhan_su_id integer NOT NULL REFERENCES luong_nhan_su(id) ON DELETE CASCADE,
  thang text NOT NULL CHECK (thang ~ '^\d{4}-\d{2}$'),
  nhap jsonb NOT NULL DEFAULT '{}',
  updated_by integer REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (nhan_su_id, thang)
);

-- Cài sẵn theo bảng chủ gửi 02/11/2026 (HCMAB + HC3DO). Người chưa có tài khoản CRM để user_id trống — admin gắn sau.
INSERT INTO luong_nhan_su (ten, vi_tri, user_id, cong_thuc, thu_tu, ghi_chu)
SELECT v.ten, v.vi_tri, (SELECT id FROM users WHERE username = v.username), v.ct::jsonb, v.tt, v.gc
FROM (VALUES
  ('Thủy Tiên', 'CSKH', 'tien.hckids', '[{"loai":"co_dinh","tien":4000000},{"loai":"pt_doanh_thu","pt":1}]', 1, NULL),
  ('Phan Hải', 'Sale page + CSKH', 'phanhai', '[{"loai":"pt_doanh_thu","pt":1.5},{"loai":"lieu_trinh","donGia":20000}]', 2, 'Liệu trình = 3 thùng Lotte'),
  ('Hiền', 'Kho', 'hienmoon', '[{"loai":"co_dinh","tien":2200000},{"loai":"don_van_chuyen","noi":10000,"tinh":11000,"san":7000}]', 3, NULL),
  ('Hùng', 'Web + sỉ', 'huyhung', '[{"loai":"co_dinh","tien":2000000},{"loai":"pt_doanh_thu_nguon","pt":1,"nguon":"Web"}]', 4, NULL),
  ('Khánh Ly', 'Web + sỉ', 'khanhly', '[{"loai":"co_dinh","tien":2000000}]', 5, NULL),
  ('Content', 'Content', NULL, '[{"loai":"theo_bai","donGia":20000}]', 6, '10 bài/ngày × 20.000đ'),
  ('Care sàn', 'Care sàn', NULL, '[{"loai":"pt_san","pt":1.5}]', 7, NULL),
  ('Ads', 'Ads', NULL, '[{"loai":"pt_ads","pt":5}]', 8, 'Chi phí ads chưa thuế'),
  ('Media', 'Media', NULL, '[{"loai":"co_dinh","tien":3000000}]', 9, NULL),
  ('Ngọc Anh', 'Content', NULL, '[{"loai":"co_dinh","tien":2000000}]', 10, NULL),
  ('Tú Anh', 'Content', NULL, '[{"loai":"theo_bai","donGia":20000}]', 11, '10 bài/ngày × 20.000đ'),
  ('Media group', 'Media group', NULL, '[{"loai":"co_dinh","tien":2000000}]', 12, NULL),
  ('Telesale (Resale)', 'Telesale', NULL, '[{"loai":"pt_doanh_thu","pt":4},{"loai":"pt_loi_nhuan_nguon","pt":20,"nguon":"TLsale"}]', 13, 'Gắn tài khoản resale để tự lấy doanh thu')
) AS v(ten, vi_tri, username, ct, tt, gc)
WHERE NOT EXISTS (SELECT 1 FROM luong_nhan_su);
