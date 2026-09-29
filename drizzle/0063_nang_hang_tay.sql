-- Admin nâng hạng thành viên tay cho từng khách (30/09/2026). Là SÀN — hạng theo tổng mua
-- cao hơn thì hạng đó thắng (lib/hang-thanh-vien.ts hangHieuLuc).
ALTER TABLE leads ADD COLUMN IF NOT EXISTS hang_tv_ghi_de text;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS hang_tv_ghi_de_ly_do text;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS hang_tv_ghi_de_boi integer REFERENCES users(id);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS hang_tv_ghi_de_luc timestamptz;
CREATE INDEX IF NOT EXISTS leads_hang_tv_ghi_de_idx ON leads (hang_tv_ghi_de) WHERE hang_tv_ghi_de IS NOT NULL;
