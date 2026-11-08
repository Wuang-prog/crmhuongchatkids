-- 08/11/2026 — MỘT SĐT = MỘT HỒ SƠ + KHO LOẠI.
-- gop_vao: hồ sơ PHỤ (đơn web / lead landing của khách đã có hồ sơ, hoặc hồ sơ trùng đã gộp) trỏ về
--   hồ sơ CHÍNH. Hồ sơ phụ giữ lại để tab Đơn website + báo cáo quảng cáo vẫn đủ, nhưng biến khỏi mọi
--   danh sách làm việc (lib/khach-an.ts) → một số chỉ có một người chăm.
-- kho_loai_*: khách không còn nhu cầu, nhân viên bấm "Chuyển kho loại" kèm lý do. Ẩn khỏi việc cần gọi,
--   hàng chờ, chăm sóc, chiến dịch; tra SĐT vẫn ra; tự ra khỏi kho loại khi khách nhắn / đặt lại.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS gop_vao integer REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS kho_loai_luc timestamptz;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS kho_loai_ly_do text;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS kho_loai_boi integer;
CREATE INDEX IF NOT EXISTS leads_gop_vao_idx ON leads (gop_vao) WHERE gop_vao IS NOT NULL;
CREATE INDEX IF NOT EXISTS leads_kho_loai_idx ON leads (project_id, kho_loai_luc) WHERE kho_loai_luc IS NOT NULL;
