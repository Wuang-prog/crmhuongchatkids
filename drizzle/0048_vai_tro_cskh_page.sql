-- 25/09/2026 — LOẠI TÀI KHOẢN "CSKH PAGE" (chủ: "crm này chỉ đang phục vụ telesale và
-- resale, cskh page thì chưa dùng được; vì chưa có loại tk cskh nên chưa chia được người
-- theo id nguồn đơn TLsale và CSKH trên nhanh.vn").
--
-- Ba nhóm, hai nguồn đơn Nhanh:
--   telesale (sale) + resale  → nguồn TLsale (id 31)
--   cskh (đội trực page chat) → nguồn CSKH (id 9) — tự động theo loại tài khoản
-- Chỉ THÊM giá trị enum (không đổi dòng nào). Postgres ≥12 cho ADD VALUE trong transaction,
-- miễn là không dùng giá trị mới ngay trong chính transaction đó (ở đây không dùng).
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'cskh';
ALTER TYPE project_role ADD VALUE IF NOT EXISTS 'cskh';
