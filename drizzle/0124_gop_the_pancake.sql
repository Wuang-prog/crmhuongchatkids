-- GỘP THẺ TÊN PANCAKE (01/12/2026 — chủ: "làm cho a phần gộp và sửa tên thẻ"). HCMAB (project 1).
-- So khớp thẻ đã bỏ qua hoa/thường + khoảng trắng thừa (chuanHoaTen) nên "Thu huyền"/"Thu Huyền "
-- đã là một. Còn lệch KHÁC CHỮ — đo 60 ngày tới 01/12/2026:
--   "Thắm" 976 hội thoại (dòng nhân sự chỉ khai "Nguyễn Thắm") · "Như quỳnh" 96 (dòng khai "Nhu quynh")
--   "Xuyến chi" 7.495 hội thoại — CHƯA có dòng nhân sự · "CLy" 51 + "Cao Ly" 10 (Khánh Ly Sale, tài khoản 101,
--   tên NV Nhanh "Cao Khánh Ly") · "Hồng Hạnh" 49 (tên NV Nhanh "Đỗ Hồng Hạnh") · "Linhh" 156.
-- "Ly" (277) CỐ Ý để trống: không rõ Vũ Phương Ly hay Cao Khánh Ly (như ghi chú 0047).
-- Thẻ trạng thái ("đã lên đơn", "Chưa vào đơn", "đang tv"…) không phải tên người — không nối.

UPDATE nhan_su_ban_hang SET the_pancake = array_append(the_pancake, 'Thắm'), updated_at = now()
WHERE project_id = 1 AND id = 5 AND NOT ('Thắm' = ANY(the_pancake));

UPDATE nhan_su_ban_hang SET the_pancake = array_append(the_pancake, 'Như quỳnh'), updated_at = now()
WHERE project_id = 1 AND id = 1 AND NOT ('Như quỳnh' = ANY(the_pancake));

INSERT INTO nhan_su_ban_hang (project_id, ten, nhom, user_id, the_pancake, ten_nhanh)
SELECT 1, 'Xuyến Chi', 'sale', NULL, ARRAY['Xuyến chi'], '{}'::text[]
WHERE EXISTS (SELECT 1 FROM projects WHERE id = 1)
  AND NOT EXISTS (SELECT 1 FROM nhan_su_ban_hang WHERE project_id = 1 AND lower(ten) = lower('Xuyến Chi'));

INSERT INTO nhan_su_ban_hang (project_id, ten, nhom, user_id, the_pancake, ten_nhanh)
SELECT 1, 'Cao Khánh Ly', 'sale',
       (SELECT id FROM users WHERE id = 101 AND role = 'sale_page'), ARRAY['CLy', 'Cao Ly'], ARRAY['Cao Khánh Ly']
WHERE EXISTS (SELECT 1 FROM projects WHERE id = 1)
  AND NOT EXISTS (SELECT 1 FROM nhan_su_ban_hang WHERE project_id = 1 AND lower(ten) = lower('Cao Khánh Ly'))
  AND NOT EXISTS (SELECT 1 FROM nhan_su_ban_hang WHERE project_id = 1 AND user_id = 101);

INSERT INTO nhan_su_ban_hang (project_id, ten, nhom, user_id, the_pancake, ten_nhanh)
SELECT 1, 'Đỗ Hồng Hạnh', 'sale', NULL, ARRAY['Hồng Hạnh'], ARRAY['Đỗ Hồng Hạnh']
WHERE EXISTS (SELECT 1 FROM projects WHERE id = 1)
  AND NOT EXISTS (SELECT 1 FROM nhan_su_ban_hang WHERE project_id = 1 AND lower(ten) = lower('Đỗ Hồng Hạnh'));

INSERT INTO nhan_su_ban_hang (project_id, ten, nhom, user_id, the_pancake, ten_nhanh)
SELECT 1, 'Linh', 'sale', NULL, ARRAY['Linhh'], '{}'::text[]
WHERE EXISTS (SELECT 1 FROM projects WHERE id = 1)
  AND NOT EXISTS (SELECT 1 FROM nhan_su_ban_hang WHERE project_id = 1 AND lower(ten) = lower('Linh'));
