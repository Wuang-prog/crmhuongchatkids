-- 28/09/2026 — GHIM TIN NHẮN trong Hộp thư (chủ: "thêm cho tôi tính năng ghim tin nhắn").
-- Ghim nằm ở CRM (Pancake/Facebook không cho ghim tin qua API): tin quan trọng của khách
-- (địa chỉ, cân nặng bé, yêu cầu riêng…) hiện thành dải trên đầu khung chat.
-- Chỉ THÊM cột có thể rỗng — không động dòng cũ.
ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS ghim_luc timestamptz;
ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS ghim_boi integer REFERENCES users(id);
CREATE INDEX IF NOT EXISTS conversation_messages_ghim_idx
  ON conversation_messages (conversation_id, ghim_luc) WHERE ghim_luc IS NOT NULL;
