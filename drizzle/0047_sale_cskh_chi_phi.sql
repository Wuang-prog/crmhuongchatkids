-- 25/09/2026 — Tab "Sale & CSKH" + tab "Marketing · chi phí" + lợi nhuận tạm tính.
-- Chủ: "tag riêng Sale (CSKH: nhận bao nhiêu số/ngày, đã chăm bao nhiêu, doanh thu;
-- Sale: mess nhận, số đơn, doanh thu)" · "Dashboard: doanh thu/chi phí PR %, lợi nhuận
-- tạm tính, top 5 SP" · "tab marketing-chi phí: nhập ads, KOL, VPP, tiền nhà, điện nước".

-- NHÂN SỰ BÁN HÀNG — nối một NGƯỜI với các dấu vết của họ ở từng hệ:
--   · thẻ tên trên hội thoại Pancake (đội Sale chat nhận việc bằng thẻ, vd "Nhu quynh")
--   · tên nhân viên trên đơn Nhanh (đội Sale lên đơn thẳng trên Nhanh, vd "Quỳnh Như")
--   · tài khoản CRM (đội CSKH nhận khách giao chăm + lên đơn từ CRM)
-- Đội Sale KHÔNG có tài khoản CRM, và thẻ/tên Nhanh viết khác nhau ("Nhu quynh" vs
-- "Quỳnh Như") nên không suy tự động được — bảng này là nơi QL chốt ai là ai.
CREATE TABLE IF NOT EXISTS nhan_su_ban_hang (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  ten text NOT NULL,
  nhom text NOT NULL CHECK (nhom IN ('sale', 'cskh')),
  user_id integer REFERENCES users(id),
  the_pancake text[] NOT NULL DEFAULT '{}',
  ten_nhanh text[] NOT NULL DEFAULT '{}',
  dang_lam boolean NOT NULL DEFAULT true,
  updated_by integer REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS nhan_su_ban_hang_ten_uniq
  ON nhan_su_ban_hang (project_id, lower(ten));

-- SỔ CHI PHÍ theo job. Ads Meta KHÔNG nhập ở đây mà tự kéo từ tài khoản quảng cáo đã
-- nối; loại 'ads' ở đây chỉ để cộng THÊM (TikTok, điều chỉnh…).
CREATE TABLE IF NOT EXISTS chi_phi (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  ngay date NOT NULL,
  loai text NOT NULL CHECK (loai IN ('ads', 'kol', 'van_phong_pham', 'tien_nha', 'dien_nuoc', 'khac')),
  so_tien bigint NOT NULL CHECK (so_tien > 0),
  ghi_chu text,
  nguoi_nhap integer NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chi_phi_job_ngay_idx ON chi_phi (project_id, ngay);

-- % GIÁ VỐN trên doanh thu, theo job — để "lợi nhuận tạm tính" không cao ảo. Nhanh
-- không lưu giá nhập đáng tin (avgCost = đúng giá bán) nên phải khai tay.
CREATE TABLE IF NOT EXISTS cau_hinh_tai_chinh (
  project_id integer PRIMARY KEY REFERENCES projects(id),
  gia_von_phan_tram numeric(5, 2) CHECK (gia_von_phan_tram >= 0 AND gia_von_phan_tram < 100),
  updated_by integer REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- GHÉP SẴN đội Sale của job hcmab từ dữ liệu 09/2026 (thẻ Pancake 30 ngày × tên NV trên
-- đơn Nhanh). Thẻ "Ly" để TRỐNG có chủ ý: không rõ là Vũ Phương Ly hay Cao Khánh Ly —
-- nó hiện ở mục "Chưa nối" trên trang để QL tự chọn. So khớp không phân biệt hoa/thường.
INSERT INTO nhan_su_ban_hang (project_id, ten, nhom, the_pancake, ten_nhanh)
SELECT p.id, v.ten, 'sale', v.the_pancake, v.ten_nhanh
FROM projects p
CROSS JOIN (VALUES
  ('Quỳnh Như',       ARRAY['Nhu quynh'],         ARRAY['Quỳnh Như']),
  ('Vũ Phương Ly',    ARRAY['Phương Ly'],         ARRAY['Vũ Phương Ly']),
  ('Phạm Thu Huyền',  ARRAY['Thu huyền'],         ARRAY['Phạm Thu Huyền']),
  ('Thu Hằng',        ARRAY['Thu Hằng'],          ARRAY['Thu Hằng']),
  ('Nguyễn Thị Thắm', ARRAY['Thắm', 'Nguyễn Thắm'], ARRAY['Nguyễn Thị Thắm', 'Nguyễn Thắm']),
  ('Xuyến Chi',       ARRAY['Xuyến chi'],         ARRAY[]::text[]),
  ('Đỗ Văn Hoàng',    ARRAY['Hoàng'],             ARRAY['Đỗ Văn Hoàng']),
  ('Cao Khánh Ly',    ARRAY['CLy'],               ARRAY['Cao Khánh Ly']),
  ('Đỗ Hồng Hạnh',    ARRAY['Hồng Hạnh'],         ARRAY['Đỗ Hồng Hạnh']),
  ('Linh',            ARRAY['Linhh'],             ARRAY[]::text[])
) AS v(ten, the_pancake, ten_nhanh)
WHERE p.slug = 'hcmab'
ON CONFLICT DO NOTHING;

-- ĐỘI CSKH = tài khoản vai trò resale đang làm ở từng job. Thuỷ Tiên lên cả đơn thẳng
-- trên Nhanh bằng tài khoản riêng "Thủy Tiên cskh" (23 đơn T9) → nối luôn tên đó.
INSERT INTO nhan_su_ban_hang (project_id, ten, nhom, user_id, ten_nhanh)
SELECT pm.project_id, u.display_name, 'cskh', u.id,
       CASE WHEN u.username = 'tien.hckids' THEN ARRAY['Thủy Tiên cskh'] ELSE ARRAY[]::text[] END
FROM project_members pm
JOIN users u ON u.id = pm.user_id
WHERE pm.role = 'resale' AND u.active
ON CONFLICT DO NOTHING;
