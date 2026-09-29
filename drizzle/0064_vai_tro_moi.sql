-- 01/10/2026 — chủ: "thêm 3 vai trò Kế toán, Kho Tổng, Marketing. Tách CSKH page và Sale
-- page thành 2 vai trò riêng biệt". Chỉ THÊM giá trị enum (không đổi dòng nào; người đang
-- là cskh giữ nguyên CSKH page — admin tự chuyển ai là Sale page). Như 0048: ADD VALUE
-- chạy được trong transaction vì không dùng giá trị mới ngay trong đó.
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'sale_page';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'ke_toan';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'kho';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'marketing';
ALTER TYPE project_role ADD VALUE IF NOT EXISTS 'sale_page';
ALTER TYPE project_role ADD VALUE IF NOT EXISTS 'ke_toan';
ALTER TYPE project_role ADD VALUE IF NOT EXISTS 'kho';
ALTER TYPE project_role ADD VALUE IF NOT EXISTS 'marketing';
