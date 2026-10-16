-- 16/10/2026 — chủ: "phần nhập chi phí này cho tôi thêm nguồn page nào Kids - Mommy hay Kids by HC".
-- Nguồn page của khoản chi (nhãn trong lib/tai-chinh.ts PAGE_CHI_PHI); NULL = chi chung (khoản cũ, vận hành).
ALTER TABLE chi_phi ADD COLUMN IF NOT EXISTS nguon_page text;
