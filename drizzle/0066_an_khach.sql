-- 01/10/2026 — admin "xóa" khách ĐÃ CÓ ĐƠN = ẨN (giữ đơn, COD, doanh thu, báo cáo). Khách
-- chưa có đơn vẫn xóa hẳn như cũ. Lọc ở danh sách làm việc: lib/khach-an.ts.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS an_luc timestamptz;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS an_boi integer REFERENCES users(id);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS an_ly_do text;
CREATE INDEX IF NOT EXISTS leads_an_luc_idx ON leads (project_id) WHERE an_luc IS NOT NULL;
