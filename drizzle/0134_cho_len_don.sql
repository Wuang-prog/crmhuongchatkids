-- KHÁCH ĐÃ CHỐT MÀ CHƯA LÊN ĐƠN (04/12/2026, lib/cho-len-don.ts).
-- Mỗi dòng = một lần khách chốt trong chat (tin tóm tắt đơn của sale / khách gửi SĐT / mẫu địa chỉ).
-- cho → da_len (có đơn) | khong_len (3 ngày không có đơn) | bo_qua (nhân viên bấm "Khách không mua").
create table if not exists cho_len_don (
  id serial primary key,
  project_id integer not null references projects(id) on delete cascade,
  conversation_id integer not null references conversations(id) on delete cascade,
  tin_id integer not null,
  tin_luc timestamptz not null,
  nguon text not null check (nguon in ('shop_chot', 'khach_sdt', 'khach_dia_chi')),
  s9 text,
  nguoi_uid integer references users(id) on delete set null,
  nguoi_ten text,
  trang_thai text not null default 'cho' check (trang_thai in ('cho', 'da_len', 'khong_len', 'bo_qua')),
  don_id integer,
  don_luc timestamptz,
  phut_len integer,
  bao_nguoi_luc timestamptz,
  bao_ql_luc timestamptz,
  xu_ly_boi integer references users(id) on delete set null,
  xu_ly_luc timestamptz,
  tao_luc timestamptz not null default now()
);
create unique index if not exists cho_len_don_tin_uniq on cho_len_don (tin_id);
-- Một hội thoại chỉ có MỘT lượt đang chờ.
create unique index if not exists cho_len_don_mo_uniq on cho_len_don (conversation_id) where trang_thai = 'cho';
create index if not exists cho_len_don_job_idx on cho_len_don (project_id, tin_luc desc);
