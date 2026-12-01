-- GHÉP TÊN HÀNG TRÊN ĐƠN NHANH ↔ MỤC KHO KIẾN THỨC (01/12/2026, lib/ai/agent-san-pham.ts ghepTenDon).
-- Tên dòng SP trên đơn ("VITAMIN D3K2 DROP", "Canxi hàn gói lẻ") khác tên kho ("Vitamin D3K2 Pure Vitality 30ml") và kho
-- hầu như chưa gắn mã Nhanh → agent sản phẩm đếm ra 0 đơn. SIMI ghép một lần (kho_id NULL = không thuộc mục kho nào),
-- lưu lại; tên mới xuất hiện thì ghép thêm. Sửa tay được bằng SQL (về sau có màn).
CREATE TABLE IF NOT EXISTS kho_ghep_ten_don (
  project_id integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  ten text NOT NULL,
  kho_id integer REFERENCES kho_kien_thuc(id) ON DELETE SET NULL,
  luc timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, ten)
);
