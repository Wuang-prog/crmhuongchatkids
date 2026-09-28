-- 28/09/2026 — TAB "VIỆC CẦN LÀM HÔM NAY" (chủ đặc tả): lịch chăm 3/5/7/15 ngày TÍNH THEO
-- TỪNG ĐƠN giao thành công (shipping_orders.shipped_at — 7.474/7.474 đơn đã giao có mốc
-- này), trạng thái "Đã liên hệ, chờ phản hồi", lưu PHẢN HỒI của khách, và kịch bản câu hỏi
-- theo sản phẩm × mốc.

ALTER TYPE viec_cham_trang_thai ADD VALUE IF NOT EXISTS 'da_lien_he';

ALTER TABLE care_tasks ADD COLUMN IF NOT EXISTS shipping_order_id integer REFERENCES shipping_orders(id);
ALTER TABLE care_tasks ADD COLUMN IF NOT EXISTS phan_hoi text;
ALTER TABLE care_tasks ADD COLUMN IF NOT EXISTS cap_nhat_luc timestamptz;
ALTER TABLE care_tasks ADD COLUMN IF NOT EXISTS cap_nhat_boi integer REFERENCES users(id);

-- Việc cũ (sinh theo khách) → gắn vào đơn giao gần mốc nhất của khách đó, để lịch mới theo
-- đơn không đẻ trùng một việc đã có.
UPDATE care_tasks t SET shipping_order_id = (
  SELECT s.id FROM shipping_orders s
  WHERE s.lead_id = t.lead_id AND s.status = 'da_giao' AND s.is_mock = false AND s.shipped_at IS NOT NULL
  ORDER BY abs(extract(epoch FROM (s.shipped_at - (t.due_at - t.moc * interval '1 day'))))
  LIMIT 1)
WHERE t.shipping_order_id IS NULL;

-- Duy nhất theo (đơn, mốc) — khách mua lại có lịch riêng cho đơn mới. Việc cũ không tìm
-- được đơn vẫn giữ luật cũ (khách, mốc).
DROP INDEX IF EXISTS care_tasks_lead_moc_uniq;
CREATE UNIQUE INDEX IF NOT EXISTS care_tasks_don_moc_uniq ON care_tasks (shipping_order_id, moc)
  WHERE shipping_order_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS care_tasks_lead_moc_cu_uniq ON care_tasks (lead_id, moc)
  WHERE shipping_order_id IS NULL;

-- KỊCH BẢN CHĂM theo nhóm sản phẩm: tu_khoa khớp tên sản phẩm trên đơn; theo_moc =
-- {"3": {"cauHoi": [...], "tinNhan": "..."}, "5": …}. Chỉ kịch bản ĐÃ DUYỆT mới hiện cho
-- nhân viên (nội dung dựa trên hướng dẫn sử dụng đã duyệt). Nhóm mac_dinh = dùng khi đơn
-- không khớp nhóm nào.
CREATE TABLE IF NOT EXISTS kich_ban_cham (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  ten text NOT NULL,
  tu_khoa text[] NOT NULL DEFAULT '{}',
  mac_dinh boolean NOT NULL DEFAULT false,
  thu_tu integer NOT NULL DEFAULT 100,
  theo_moc jsonb NOT NULL DEFAULT '{}'::jsonb,
  da_duyet boolean NOT NULL DEFAULT false,
  duyet_boi integer REFERENCES users(id),
  duyet_luc timestamptz,
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS kich_ban_cham_job_idx ON kich_ban_cham (project_id, thu_tu);

-- Kịch bản khởi đầu cho mọi job: canxi / chiều cao (đúng ví dụ chủ gửi 28/09) + mặc định.
INSERT INTO kich_ban_cham (project_id, ten, tu_khoa, mac_dinh, thu_tu, da_duyet, duyet_luc, theo_moc)
SELECT p.id, 'Canxi · hỗ trợ chiều cao', ARRAY['canxi','calci','calcium','chiều cao','chieu cao'], false, 10, true, now(),
  jsonb_build_object(
    '3', jsonb_build_object('cauHoi', jsonb_build_array('Chị đã cho bé dùng chưa, có cần em gửi lại hướng dẫn sử dụng không ạ?'),
         'tinNhan', 'Dạ em chào chị {ten} ạ, bé nhà mình đã dùng canxi được mấy hôm rồi chị? Chị cần em gửi lại hướng dẫn sử dụng không ạ?'),
    '5', jsonb_build_object('cauHoi', jsonb_build_array('Bé có dễ uống không, chị có gặp khó khăn khi cho bé dùng không?'),
         'tinNhan', 'Dạ chị {ten} ơi, bé có dễ uống không chị? Chị có gặp khó khăn gì khi cho bé dùng không để em hỗ trợ ạ.'),
    '7', jsonb_build_object('cauHoi', jsonb_build_array('Trong quá trình dùng, bé có khó chịu hay có biểu hiện nào chị muốn trao đổi thêm không?'),
         'tinNhan', 'Dạ chị {ten}, bé dùng được một tuần rồi ạ. Trong quá trình dùng bé có khó chịu hay biểu hiện gì chị muốn trao đổi thêm không ạ?'),
    '15', jsonb_build_object('cauHoi', jsonb_build_array('Chị thấy sản phẩm có thuận tiện cho bé sử dụng không, có vướng mắc nào cần em hỗ trợ thêm?'),
         'tinNhan', 'Dạ chị {ten} ơi, chị thấy sản phẩm có thuận tiện cho bé dùng không ạ? Có vướng mắc gì chị cứ nhắn em hỗ trợ thêm nhé.'))
FROM projects p
WHERE NOT EXISTS (SELECT 1 FROM kich_ban_cham k WHERE k.project_id = p.id);

INSERT INTO kich_ban_cham (project_id, ten, tu_khoa, mac_dinh, thu_tu, da_duyet, duyet_luc, theo_moc)
SELECT p.id, 'Mặc định (mọi sản phẩm)', '{}', true, 1000, true, now(),
  jsonb_build_object(
    '3', jsonb_build_object('cauHoi', jsonb_build_array('Chị đã nhận hàng và cho bé dùng chưa ạ?', 'Chị cần em hướng dẫn lại cách dùng, liều dùng không ạ?'),
         'tinNhan', 'Dạ em chào chị {ten} ạ, chị nhận hàng rồi đúng không ạ? Bé đã dùng chưa chị, chị cần em hướng dẫn lại cách dùng không ạ?'),
    '5', jsonb_build_object('cauHoi', jsonb_build_array('Bé dùng có hợp không, có dễ uống không ạ?', 'Chị có gặp khó khăn gì khi cho bé dùng không?'),
         'tinNhan', 'Dạ chị {ten} ơi, bé dùng có hợp không chị? Chị có gặp khó khăn gì khi cho bé dùng không để em hỗ trợ ạ.'),
    '7', jsonb_build_object('cauHoi', jsonb_build_array('Sau một tuần, chị thấy bé thế nào ạ?', 'Bé có biểu hiện gì chị muốn trao đổi thêm không?'),
         'tinNhan', 'Dạ chị {ten}, bé dùng được một tuần rồi ạ. Chị thấy bé thế nào, có gì chị muốn trao đổi thêm không ạ?'),
    '15', jsonb_build_object('cauHoi', jsonb_build_array('Chị thấy sản phẩm có thuận tiện không, có vướng mắc gì cần hỗ trợ?', 'Sản phẩm sắp hết chưa ạ, chị có muốn em giữ hàng cho đợt tiếp không?'),
         'tinNhan', 'Dạ chị {ten} ơi, chị thấy sản phẩm có thuận tiện cho bé dùng không ạ? Nếu sắp hết chị báo em để em chuẩn bị đợt tiếp cho bé nhé.'))
FROM projects p
WHERE NOT EXISTS (SELECT 1 FROM kich_ban_cham k WHERE k.project_id = p.id AND k.mac_dinh);
