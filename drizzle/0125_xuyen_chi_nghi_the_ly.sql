-- 01/12/2026 — chủ: "Xuyến chi đã nghỉ rồi. Thẻ ly chuyển về phương ly". HCMAB (project 1).
-- Xuyến Chi: giữ dòng (lịch sử hội thoại/đơn cũ vẫn đúng người) nhưng dang_lam = false → ra khỏi
-- bảng điểm tuần; khách mang thẻ "Xuyến chi" còn đang chờ tính "chưa ai nhận" để đội page được báo.
UPDATE nhan_su_ban_hang SET dang_lam = false, updated_at = now()
WHERE project_id = 1 AND ten = 'Xuyến Chi';

-- Thẻ "Ly" (277 hội thoại / 60 ngày, để trống từ 0047) → Vũ Phương Ly. Chỉ thêm khi chưa dòng nào khai "ly".
UPDATE nhan_su_ban_hang SET the_pancake = array_append(the_pancake, 'Ly'), updated_at = now()
WHERE project_id = 1 AND ten = 'Vũ Phương Ly'
  AND NOT EXISTS (
    SELECT 1 FROM nhan_su_ban_hang n, unnest(n.the_pancake) t
    WHERE n.project_id = 1 AND lower(btrim(t)) = 'ly'
  );
