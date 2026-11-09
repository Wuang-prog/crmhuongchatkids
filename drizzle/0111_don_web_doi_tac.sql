-- MÃ ĐỐI TÁC CỦA ĐƠN WEB (09/11/2026). Web gửi maDoiTac + nguonDon; cột riêng để lọc và thống kê theo đối tác.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS ma_doi_tac text;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS nguon_don text;
CREATE INDEX IF NOT EXISTS leads_ma_doi_tac_idx ON leads (project_id, ma_doi_tac) WHERE ma_doi_tac IS NOT NULL;

-- Điền một lần cho đơn đã nhận, từ phần CRM có lưu (mã trong web_don hoặc note "[Đối tác XXX]").
UPDATE leads SET
  ma_doi_tac = coalesce(
    substring(source_meta->'web_don'->>'doiTac' from '^[A-Z0-9]{2,16}$'),
    substring(source_meta->'web_don'->>'note' from '\[Đối tác\s+([A-Z0-9]{2,16})\]')
  ),
  nguon_don = 'Đối tác'
WHERE source_meta->>'tu_web' = 'true' AND ma_doi_tac IS NULL AND (
  source_meta->'web_don'->>'doiTac' ~ '^[A-Z0-9]{2,16}$'
  OR source_meta->'web_don'->>'note' ~ '\[Đối tác\s+[A-Z0-9]{2,16}\]'
);
