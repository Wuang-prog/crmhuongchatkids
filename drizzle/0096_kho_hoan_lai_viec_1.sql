-- 02/11/2026 — HOÀN LẠI "VIỆC 1" CỦA 0095 (chủ: "tồn kho chưa quay về đoạn đó" — đưa tồn về như trước khi trừ
-- 51 đơn). 0095 đổi cho_giao → false cho 51 đơn tạo sau kiểm kê 28/10 đã đóng gói trước 02/11 (dòng sổ do 0093
-- ghi lúc 12:07 hôm nay) → nay trả về cho_giao = true: chỉ trừ khi giao thành công, như trước 0095.
-- Không đổi gì khác (bảng quy đổi thùng, hàng hoàn giữ nguyên). Đơn đóng gói mới vẫn trừ ngay khi đóng gói.
UPDATE kho_don_giao g SET cho_giao = true
FROM shipping_orders s
WHERE g.khoa = '' AND g.nguon = 'don' AND s.id = g.don_id AND NOT g.cho_giao AND NOT g.truoc_moc
  AND g.luc >= '2026-11-02 12:07:00+07' AND g.luc < '2026-11-02 12:08:00+07'
  AND s.created_at > '2026-10-28 16:45:21+07';
