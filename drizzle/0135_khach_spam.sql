-- KHÁCH SPAM (04/12/2026, chủ: "loại bỏ thông báo tin nhắn đó vì có những khách spam").
-- Đánh dấu ở trang Khách đang chờ → hội thoại không vào danh sách chờ, không bắn thông báo
-- tin mới / khách chờ, không tính số đỏ. Bỏ đánh dấu = về như cũ.
alter table conversations add column if not exists spam_luc timestamptz;
alter table conversations add column if not exists spam_boi integer references users(id) on delete set null;
