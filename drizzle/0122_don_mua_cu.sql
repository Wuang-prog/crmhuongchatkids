-- ĐƠN MUA TRƯỚC KHI CÓ CRM / NHANH (29/11/2026 — chủ: "cập nhật lại lịch sử mua hàng và tổng doanh thu
-- của khách suri huỳnh"). Nhanh chỉ có đơn từ 05/2025; đơn cũ hơn nhập tay vào đây.
-- CHỈ cộng vào tổng mua của KHÁCH (leads.tong_mua → hạng thành viên, web tongChiTieu/soDon) + lịch sử
-- mua. KHÔNG vào doanh thu / báo cáo / kho / thưởng (không phải shipping_orders, không phải resale_orders).
CREATE TABLE IF NOT EXISTS don_mua_cu (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  lead_id integer NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  ngay timestamptz NOT NULL,
  -- [{ "ten": "...", "sl": 1, "tien": 995000 }] — tien = thành tiền dòng.
  san_pham jsonb NOT NULL DEFAULT '[]'::jsonb,
  giam bigint NOT NULL DEFAULT 0,
  tong bigint NOT NULL CHECK (tong >= 0 AND tong <= 2000000000),
  ghi_chu text,
  tao_boi integer REFERENCES users(id) ON DELETE SET NULL,
  tao_luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS don_mua_cu_lead_idx ON don_mua_cu (lead_id);
CREATE INDEX IF NOT EXISTS don_mua_cu_project_idx ON don_mua_cu (project_id);

-- Khách Suri Huỳnh 0974585855, job HC Kids (hồ sơ #1854) — lịch sử chủ gửi 29/11/2026.
-- Đơn 02/06/2023 chủ ghi "1.1195.000" = 1.195.000 (chủ xác nhận). Tổng 9 đơn = 121.853.000.
INSERT INTO don_mua_cu (project_id, lead_id, ngay, san_pham, giam, tong, ghi_chu, tao_boi)
SELECT l.project_id, l.id, x.ngay::timestamptz, x.sp::jsonb, x.giam, x.tong, 'Lịch sử mua trước Nhanh — chủ nhập 29/11/2026', 1
FROM leads l
CROSS JOIN (VALUES
  ('2023-04-21 12:00+07', '[{"ten":"Thạch vitamin vị xoài","sl":1,"tien":995000},{"ten":"Tẩy trang","sl":1,"tien":680000},{"ten":"Kem CN Cell","sl":1,"tien":733000}]', 0, 2408000),
  ('2023-05-14 12:00+07', '[{"ten":"Pure NMN","sl":3,"tien":14850000}]', 0, 14850000),
  ('2023-06-02 12:00+07', '[{"ten":"Thạch tăng cao","sl":1,"tien":1195000}]', 0, 1195000),
  ('2023-06-20 12:00+07', '[{"ten":"Pure NMN","sl":3,"tien":14850000}]', 0, 14850000),
  ('2023-08-16 12:00+07', '[{"ten":"Pure NMN","sl":3,"tien":14850000},{"ten":"KCN nhũ tương","sl":1,"tien":1250000}]', 0, 16100000),
  ('2023-09-04 12:00+07', '[{"ten":"Thạch vitamin vị xoài","sl":2,"tien":1990000}]', 0, 1990000),
  ('2023-11-23 12:00+07', '[{"ten":"Pure NMN","sl":3,"tien":14850000},{"ten":"Thạch vitamin vị xoài","sl":1,"tien":995000}]', 0, 15845000),
  ('2023-12-13 12:00+07', '[{"ten":"Pure NMN","sl":5,"tien":24750000},{"ten":"Thạch tăng cao","sl":2,"tien":2150000}]', 0, 26900000),
  ('2024-06-27 12:00+07', '[{"ten":"Kem Meso bạc","sl":1,"tien":2850000},{"ten":"Serum Meso bạc","sl":1,"tien":2800000},{"ten":"Serum làm sáng da","sl":1,"tien":1550000},{"ten":"Serum chống lão hoá","sl":1,"tien":1550000},{"ten":"Thạch tăng cao","sl":1,"tien":1195000},{"ten":"NMN Regene","sl":3,"tien":20850000}]', 3080000, 27715000)
) AS x(ngay, sp, giam, tong)
WHERE l.id = 1854 AND right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9) = '974585855'
  AND NOT EXISTS (SELECT 1 FROM don_mua_cu d WHERE d.lead_id = 1854);

-- Tổng mua mới cho mọi hồ sơ cùng SĐT trong job (khớp capNhatTongMua: đơn Nhanh đã giao + đơn mua cũ).
WITH k AS (
  SELECT id, project_id, right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9) AS p
  FROM leads WHERE project_id = (SELECT project_id FROM leads WHERE id = 1854)
    AND right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9) = '974585855'
)
UPDATE leads l SET tong_mua =
  coalesce((SELECT sum(s.cod_amount) FROM shipping_orders s WHERE s.lead_id IN (SELECT id FROM k) AND s.status = 'da_giao' AND s.is_mock = false), 0)
  + coalesce((SELECT sum(d.tong) FROM don_mua_cu d WHERE d.lead_id IN (SELECT id FROM k)), 0)
FROM k WHERE l.id = k.id;
