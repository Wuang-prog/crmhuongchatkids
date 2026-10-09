-- 09/10/2026 — chủ: "Vậy thôi tôi không cần nữa trở về như cũ" — bỏ kéo ảnh cho MỌI hội thoại, chỉ
-- kéo cho hội thoại có hồ sơ CRM như migration 0077. Gỡ chỉ mục 0078 (không còn truy vấn dùng).
DROP INDEX IF EXISTS conversations_avatar_cho_tat_ca_idx;
