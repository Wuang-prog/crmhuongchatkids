-- 08/09/2026 — TÊN NGƯỜI LÊN ĐƠN BÊN NHANH ➜ TÀI KHOẢN CRM.
-- Đo tháng 9: 17/17 đơn đầu (40.652.400đ) không thuộc về nhân sự nào trong CRM, vì đơn
-- đầu về qua đồng bộ Nhanh còn người lên đơn bên Nhanh không có tài khoản CRM. Doanh số
-- theo người, bảng xếp hạng và thưởng đều mất phần đơn đầu mà không có dấu hiệu nào.
-- Không khớp tên tự động: công ty có hai người tên Hằng, ghép nhầm là sai tiền.
CREATE TABLE IF NOT EXISTS "nhanh_sale_map" (
  "id" serial PRIMARY KEY NOT NULL,
  "project_id" integer NOT NULL REFERENCES "projects"("id"),
  "ten_nhanh" text NOT NULL,
  "user_id" integer NOT NULL REFERENCES "users"("id"),
  "mapped_by" integer REFERENCES "users"("id"),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "nhanh_sale_map_uniq" ON "nhanh_sale_map" ("project_id","ten_nhanh");

-- Gán bù chạy trên điều kiện source_meta->>nhanh_sale; không có chỉ số thì mỗi lần gán
-- là quét toàn bảng leads.
CREATE INDEX IF NOT EXISTS "leads_nhanh_sale_idx" ON "leads" (("source_meta"->>'nhanh_sale')) WHERE "assigned_to" IS NULL;
