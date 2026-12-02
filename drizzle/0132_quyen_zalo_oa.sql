-- Quyền xem mục Zalo OA (02/12/2026 — chủ: "đưa hội thoại Zalo OA thành 1 tab riêng, admin set quyền ai được xem"). Admin luôn xem được.
ALTER TABLE users ADD COLUMN IF NOT EXISTS xem_zalo_oa boolean NOT NULL DEFAULT false;
