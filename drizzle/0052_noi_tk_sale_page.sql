-- 29/09/2026 — PHÂN QUYỀN ĐƠN (lib/pham-vi-don.ts): người không phải admin chỉ xem đơn ghi
-- nhận cho chính mình; đơn kéo từ Nhanh nhận chủ qua TÊN NV Nhanh ↔ dòng nhân sự ↔ tài
-- khoản. Hai tài khoản Sale Page (vai trò cskh) đã có nhưng CHƯA nối vào dòng nhân sự của
-- họ → sau khi siết quyền họ sẽ thấy 0 đơn. Nối đúng người (chủ xác nhận bộ phận 29/09):
--   nhuquynh  "Như Quỳnh Sale"  → dòng "Quỳnh Như"    (thẻ Nhu quynh, NV Nhanh Quỳnh Như)
--   phuongly  "Phương Ly Sale"  → dòng "Vũ Phương Ly" (thẻ Phương Ly, NV Nhanh Vũ Phương Ly)
-- Chỉ điền khi dòng còn trống tài khoản — không đè nối tay đã có.
UPDATE nhan_su_ban_hang n SET user_id = u.id
FROM users u
WHERE u.username = 'nhuquynh' AND n.ten = 'Quỳnh Như' AND n.user_id IS NULL;

UPDATE nhan_su_ban_hang n SET user_id = u.id
FROM users u
WHERE u.username = 'phuongly' AND n.ten = 'Vũ Phương Ly' AND n.user_id IS NULL;
