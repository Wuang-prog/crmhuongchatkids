-- HẾT CREDIT API (09/11/2026): mốc phát hiện hết credit và lần thử lại gần nhất. het_credit_luc NULL = AI bình thường.
ALTER TABLE ai_cau_hinh ADD COLUMN IF NOT EXISTS het_credit_luc timestamptz;
ALTER TABLE ai_cau_hinh ADD COLUMN IF NOT EXISTS thu_lai_luc timestamptz;
