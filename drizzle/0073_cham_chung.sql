-- 05/10/2026 — CHĂM CHUNG THEO JOB (chủ: "chia data chờ phân công về các D trong việc cần
-- làm hôm nay ở HC COS"). HC COS: 10.310 khách, KHÔNG khách nào có người phụ trách chăm →
-- 1.051 việc D3…D60 dồn hết vào "Chờ phân công", chỉ QL thấy, CSKH không làm được.
-- Bật cờ: việc của khách CHƯA AI PHỤ TRÁCH xếp thẳng vào các D cho cả đội của job (ai gọi
-- thì ghi người đó). Job khác (HCMAB) giữ luật cũ: QL chia rồi mới hiện.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS cham_chung boolean NOT NULL DEFAULT false;
UPDATE projects SET cham_chung = true WHERE slug = 'hcc';
