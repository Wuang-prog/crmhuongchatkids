-- 29/09/2026 — NGUỒN ĐƠN THEO PAGE (chủ chọn "tự chọn theo page"). Mỗi page gắn TIỀN TỐ
-- nguồn Nhanh mà đội page vẫn chọn tay trên Nhanh: page Kids → "KT", page Mommy → "KM".
-- Đơn lên từ hộp thư đi nguồn "<tiền tố> <ads|mess> <mới|cũ>" (vd "KT ads mới", id 1) —
-- lib/nguon-page.ts. NULL = page chưa gắn → đi nguồn cũ (CSKH).
ALTER TABLE channel_accounts ADD COLUMN IF NOT EXISTS nguon_nhanh text;
UPDATE channel_accounts SET nguon_nhanh = 'KT'
  WHERE external_id = '337796096309593' AND nguon_nhanh IS NULL;
UPDATE channel_accounts SET nguon_nhanh = 'KM'
  WHERE external_id = '100612456135977' AND nguon_nhanh IS NULL;
