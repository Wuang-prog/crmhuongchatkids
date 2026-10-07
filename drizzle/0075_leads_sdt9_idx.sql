-- 07/10/2026 — CHỈ MỤC "CÙNG KHÁCH = CÙNG 9 SỐ CUỐI SĐT TRONG JOB". Lịch sử mua (lib/lich-su-mua.ts),
-- thẻ khách / hồ sơ 360 gộp theo SĐT (lib/ho-so-khach.ts `theoSdt`), tóm tắt mua ở hàng chờ đều
-- lọc bằng đúng biểu thức dưới — trước đây không có chỉ mục nên mỗi lần là dò cả bảng leads.
-- Biểu thức trong truy vấn PHẢI viết y hệt thì Postgres mới dùng chỉ mục.
CREATE INDEX IF NOT EXISTS leads_project_sdt9_idx
  ON leads (project_id, (right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9)));
