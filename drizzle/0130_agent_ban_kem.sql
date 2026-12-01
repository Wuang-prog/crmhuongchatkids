-- Agent sản phẩm: bước bán kèm (upsell). Cờ = chỉ chạy bước bán kèm + ghép lại kịch bản, dùng lại nghiên cứu + kiến thức đã có.
ALTER TABLE agent_san_pham ADD COLUMN IF NOT EXISTS chi_ban_kem boolean NOT NULL DEFAULT false;
