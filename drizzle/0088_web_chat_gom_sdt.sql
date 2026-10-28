-- 28/10/2026 — CHAT WEBSITE GOM THEO SỐ ĐIỆN THOẠI (web đã sửa: "cùng 1 khách chat từ nhiều máy = 1 cuộc
-- chat"). Khoá gom = 'sdt:' + 9 số cuối SĐT; khách chưa có SĐT giữ theo mã phiên. Cột TỰ TÍNH (generated) —
-- phiên nào vừa có SĐT là tự về đúng ô; dữ liệu cũ cùng SĐT tự gộp, không chép / xoá gì. lib/web-chat-db.ts.
ALTER TABLE web_chat_phien ADD COLUMN IF NOT EXISTS khoa text GENERATED ALWAYS AS (
  CASE WHEN length(regexp_replace(coalesce(sdt, ''), '[^0-9]', '', 'g')) >= 9
       THEN 'sdt:' || right(regexp_replace(sdt, '[^0-9]', '', 'g'), 9)
       ELSE phien END
) STORED;
CREATE INDEX IF NOT EXISTS web_chat_phien_khoa ON web_chat_phien (project_id, khoa);
