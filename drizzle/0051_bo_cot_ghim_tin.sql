-- 28/09/2026 — bỏ 2 cột của bản "ghim từng tin" (0049) làm nhầm ý chủ; ghim nay là ghim
-- HỘI THOẠI (0050). Code đã thôi dùng từ lần đẩy trước (cb18864) nên xoá an toàn.
DROP INDEX IF EXISTS conversation_messages_ghim_idx;
ALTER TABLE conversation_messages DROP COLUMN IF EXISTS ghim_luc;
ALTER TABLE conversation_messages DROP COLUMN IF EXISTS ghim_boi;
