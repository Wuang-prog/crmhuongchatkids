-- 06/12/2026 — chủ: "cho Như Quỳnh Sale có quyền xem hết tất cả các khách hàng của các bạn sale khác".
-- Cờ theo TÀI KHOẢN: danh sách khách (Khách theo sản phẩm + Excel, Khách hạng cần chăm, Thông tin khách hàng)
-- mở ra cả job như quản lý. CHỈ XEM — quyền làm việc trên khách (gọi, ghi chú, lên đơn) giữ nguyên.
alter table users add column if not exists xem_tat_ca_khach boolean not null default false;
update users set xem_tat_ca_khach = true where username = 'nhuquynh';
