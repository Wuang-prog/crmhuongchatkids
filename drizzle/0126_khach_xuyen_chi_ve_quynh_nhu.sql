-- 01/12/2026 — chủ: "Khách mang thẻ xuyến chi hãy chuyển sang cho quỳnh như" (Xuyến Chi đã nghỉ, 0125).
-- Giao trong CRM (conversations.assigned_to) cho tài khoản của dòng nhân sự "Quỳnh Như" — đo 01/12:
-- 15.893 hội thoại HCMAB mang thẻ "Xuyến chi", chưa cái nào có người được giao. Người được giao đứng
-- TRƯỚC thẻ tên ở Khách đang chờ / Khách của tôi → Quỳnh Như nhận cảnh báo + thấy các khách này.
-- KHÔNG đổi thẻ trên Pancake; không đè hội thoại đã giao cho người khác. Lịch sử bảng điểm (theo thẻ) giữ nguyên.
UPDATE conversations c SET assigned_to = n.user_id
FROM nhan_su_ban_hang n
WHERE n.project_id = 1 AND n.ten = 'Quỳnh Như' AND n.user_id IS NOT NULL
  AND c.project_id = 1 AND c.assigned_to IS NULL
  AND EXISTS (SELECT 1 FROM unnest(c.nhan) x
              WHERE lower(btrim(regexp_replace(normalize(x, NFC), '\s+', ' ', 'g'))) = 'xuyến chi');
