-- 02/11/2026 — KHO CRM (chủ: "làm việc 1 và 2 trước").
--
-- VIỆC 1 — SỬA SỔ XUẤT KHO: đơn tạo SAU kiểm kê 28/10 16:45 mà đã đóng gói trước lúc đổi quy tắc (0093) bị xếp
-- nhầm vào nhóm cho_giao (chỉ trừ khi giao xong) → 51 đơn / 437 SP chưa trừ, tồn cao ảo; đơn tự vận chuyển kẹt
-- "Đã đóng gói" thì không bao giờ trừ. Hàng của chúng CÓ trong số đếm kiểm kê → chuyển sang quy tắc mới (trừ ngay).
-- Đơn tạo TRƯỚC kiểm kê giữ cho_giao (hàng đã không có trong số đếm).
UPDATE kho_don_giao g SET cho_giao = false
FROM shipping_orders s
WHERE g.khoa = '' AND g.nguon = 'don' AND s.id = g.don_id AND g.cho_giao
  AND s.status <> 'da_giao' AND s.created_at > '2026-10-28 16:45:21+07';

UPDATE kho_don_giao g SET cho_giao = false
FROM don_san d
WHERE g.khoa = '' AND g.nguon = 'san' AND d.id = g.don_id AND g.cho_giao
  AND d.trang_thai <> 'da_giao' AND d.tao_luc > '2026-10-28 16:45:21+07';

-- VIỆC 2 — MỞ THÙNG BÁN GÓI LẺ: quy đổi thùng → gói theo cửa hàng (vd Lotte 1 thùng = 30 gói). Nút "Mở thùng"
-- ở tab Kho ghi 2 bút toán kho_nhap loai 'mo_thung': −n thùng, +n × so_goi gói (lib/kho-mo-thung.ts).
CREATE TABLE IF NOT EXISTS kho_quy_doi (
  khoa text NOT NULL,
  thung_id integer NOT NULL,
  goi_id integer NOT NULL,
  so_goi integer NOT NULL CHECK (so_goi > 0 AND so_goi <= 1000),
  updated_by integer REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (khoa, thung_id)
);

-- Số gói / thùng theo cột ĐVT của sheet "TỔNG KID-KIỂM KÊ TỒN KHO 28/10/2026" (cửa hàng chung '').
INSERT INTO kho_quy_doi (khoa, thung_id, goi_id, so_goi)
SELECT '', t.nhanh_id, g.nhanh_id, v.so_goi
FROM (VALUES
  ('TP00017', 'TP00017.G', 30), ('TP00017-2', 'TP00017-2.G', 30), ('TP00017-3', 'TP00017-3.G', 30),
  ('TPCN00051', 'TPCN00051.G', 30), ('TP00022', 'TP00022.G', 30),
  ('TP00121', 'TP00121.G', 40), ('TP00125', 'TP00125.G', 40),
  ('TP00009', 'TP00009.G', 40), ('TP00024', 'TP00024.G', 40), ('TP00020', 'TP00020.G', 40),
  ('TPCN00045', 'TPCN00045.G', 10), ('TPCN00025', 'TPCN00025.G', 90), ('TPCN00065', 'TPCN00065.G', 60),
  ('TP000108', 'TP000108.G', 24), ('MP00194', 'MP00194.M', 8)
) AS v(ma_thung, ma_goi, so_goi)
JOIN nhanh_products t ON t.business_id = '' AND t.code = v.ma_thung
JOIN nhanh_products g ON g.business_id = '' AND g.code = v.ma_goi
ON CONFLICT DO NOTHING;
