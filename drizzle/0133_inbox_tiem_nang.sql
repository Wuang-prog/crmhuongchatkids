-- KHÁCH INBOX CÓ KHẢ NĂNG RA ĐƠN (03/12/2026 — chủ: "rà soát tất cả inbox trên hộp thư xem khách nào có khả
-- năng ra đơn thì đưa vào phần tăng doanh thu cùng SIMI, nhắc các bạn sale chăm lại các khách đó").
-- Mỗi hội thoại một dòng = kết quả SIMI đọc gần nhất. Quét lại khi khách nhắn thêm (tin_khach_cuoi_at đổi).
create table if not exists inbox_tiem_nang (
  conversation_id integer primary key references conversations(id) on delete cascade,
  project_id integer not null references projects(id),
  tin_khach_cuoi_at timestamptz not null,
  diem integer not null,
  tinh_trang text not null,
  san_pham text,
  ly_do text,
  tin_goi_y text,
  co_sdt boolean not null default false,
  trang_thai text not null default 'cho',
  xu_ly_luc timestamptz,
  xu_ly_boi integer references users(id),
  model text,
  chi_phi_usd numeric(10,4) not null default 0,
  quet_luc timestamptz not null default now(),
  constraint inbox_tiem_nang_trang_thai_chk check (trang_thai in ('cho', 'da_cham', 'ra_don', 'bo_qua'))
);
create index if not exists inbox_tiem_nang_ds_idx on inbox_tiem_nang (project_id, trang_thai, diem desc);
