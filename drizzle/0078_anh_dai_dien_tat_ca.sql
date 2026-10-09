-- 09/10/2026 — KÉO ẢNH ĐẠI DIỆN CHO MỌI HỘI THOẠI (chủ: "tiếp tục kéo tất cả"). Thứ tự: hội thoại có hồ
-- sơ CRM trước, rồi người chưa có hồ sơ; mỗi nhóm mới nhất trước — chỉ mục khớp đúng ORDER BY.
CREATE INDEX IF NOT EXISTS conversations_avatar_cho_tat_ca_idx
  ON conversations ((lead_id IS NULL), tin_cuoi_at DESC NULLS LAST)
  WHERE khach_avatar_luc IS NULL;
