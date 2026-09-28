-- 28/09/2026 — GHIM HỘI THOẠI (chủ: "ghim tin nhắn nghĩa là đoạn chat của người khách
-- hàng đó" — như "Ghim hội thoại" của Pancake, KHÔNG phải ghim từng tin). Ghim RIÊNG
-- từng người (chủ chọn): ai ghim thì khách đó nằm đầu danh sách của người ấy.
-- Hai cột ghim_luc/ghim_boi của conversation_messages (0049, bản ghim-từng-tin làm nhầm)
-- không còn dùng — bỏ ở migration sau (xoá cột phải qua 2 lần đẩy).
CREATE TABLE IF NOT EXISTS hoi_thoai_ghim (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id integer NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, conversation_id)
);
