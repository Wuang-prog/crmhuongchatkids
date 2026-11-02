-- 02/11/2026 — KHO CRM: XUẤT KHO KHI ĐÃ ĐÓNG GÓI (chủ: "trong phần kho khi hàng đã đóng gói là chuyển trạng
-- thái xuất kho luôn"). Trước: chỉ trừ khi đơn giao thành công (migration 0084). Nay đơn lên mã Nhanh
-- 40 Đã đóng gói / 43 Chờ thu gom / 73 Đổi kho / 59 Đang chuyển / 60 Thành công / 61 Thất bại /
-- 71 Đang chuyển hoàn / 74 Xác nhận hoàn → ghi sổ = TRỪ ngay. Hàng về lại kho (72 Đã chuyển hoàn; huỷ sau
-- đóng gói 58 / 63 / 64 / 68) → thôi trừ. lib/kho-crm.ts.
--
-- cho_giao = true: đơn ĐÃ đóng gói / đang chuyển TỪ TRƯỚC lúc đổi quy tắc — giữ cách cũ (chỉ trừ khi giao
-- thành công), để tồn hiện tại không tụt đột ngột: nhiều đơn đã rời kệ trước kiểm kê 28/10 nên số đếm thực
-- tế đã không còn hàng của chúng (148 đơn đang "Đã đóng gói", có đơn từ tháng 9).
ALTER TABLE kho_don_giao ADD COLUMN IF NOT EXISTS cho_giao boolean NOT NULL DEFAULT false;

-- Chỉ cửa hàng đã reset (kho_moc). Hiện chỉ cửa hàng chung '' = job 1 HCMAB + job 2 HC3DO (đã kiểm 02/11).
INSERT INTO kho_don_giao (khoa, nguon, don_id, truoc_moc, cho_giao)
SELECT '', 'don', s.id, false, true
FROM shipping_orders s
WHERE EXISTS (SELECT 1 FROM kho_moc WHERE khoa = '')
  AND s.project_id IN (1, 2) AND s.is_mock = false AND s.status <> 'da_giao'
  AND s.nhanh_trang_thai IN (40, 43, 73, 59, 61, 71, 74)
ON CONFLICT DO NOTHING;

INSERT INTO kho_don_giao (khoa, nguon, don_id, truoc_moc, cho_giao)
SELECT '', 'san', d.id, false, true
FROM don_san d
WHERE EXISTS (SELECT 1 FROM kho_moc WHERE khoa = '')
  AND d.project_id IN (1, 2) AND d.trang_thai <> 'da_giao'
  AND d.trang_thai_nhanh IN (40, 43, 73, 59, 61, 71, 74)
ON CONFLICT DO NOTHING;
