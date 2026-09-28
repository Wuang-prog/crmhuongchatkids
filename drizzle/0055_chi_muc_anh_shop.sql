-- 28/09/2026 — "Ảnh gần đây" (lib/anh-gan-day.ts) quét tin SHOP có đính kèm trong 60 ngày:
-- không chỉ mục riêng thì phải lọc qua ~164 nghìn tin/60 ngày (lần đầu mở ~6 giây khi dữ
-- liệu chưa nằm trong bộ nhớ). Chỉ mục một phần — chỉ tin shop có đính kèm, nhỏ.
-- CONCURRENTLY: không khoá ghi (webhook tin nhắn vẫn chạy) — crm-migrate.sh tự chạy file
-- này ngoài transaction.
CREATE INDEX CONCURRENTLY IF NOT EXISTS conversation_messages_anh_shop_idx
  ON conversation_messages (gui_luc)
  WHERE NOT tu_khach AND dinh_kem IS NOT NULL;
