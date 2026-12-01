-- AGENT SẢN PHẨM (01/12/2026 — chủ: "1 agent nghiên cứu thông tin sản phẩm, 1 agent tìm hiểu kiến thức để tư vấn…
-- kết hợp đưa ra tư vấn tốt nhất kèm sản phẩm phù hợp"). Mỗi dòng = một sản phẩm của Kho kiến thức (đã duyệt).
--  nghien_cuu: agent Nghiên cứu sản phẩm (thông tin đã duyệt + đơn hàng + câu khách hỏi)
--  kien_thuc : agent Kiến thức tư vấn (cách đội chốt được đơn + bài kiến thức sức khoẻ đã duyệt)
--  kich_ban  : SIMI ghép hai bên thành kịch bản sale. Duyệt → chép sang kich_ban_sale (loai 'agent_sp') để SIMI dùng.
-- trang_thai: cho → dang_chay → nhap → da_duyet | an | loi.
CREATE TABLE IF NOT EXISTS agent_san_pham (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kho_id integer NOT NULL REFERENCES kho_kien_thuc(id) ON DELETE CASCADE,
  ten text NOT NULL,
  trang_thai text NOT NULL DEFAULT 'cho',
  so_lieu jsonb NOT NULL DEFAULT '{}'::jsonb,
  nghien_cuu jsonb NOT NULL DEFAULT '{}'::jsonb,
  kien_thuc jsonb NOT NULL DEFAULT '{}'::jsonb,
  kich_ban text NOT NULL DEFAULT '',
  nhu_cau text[] NOT NULL DEFAULT '{}',
  do_tuoi text[] NOT NULL DEFAULT '{}',
  loi text,
  model text,
  chi_phi_usd numeric(10, 4) NOT NULL DEFAULT 0,
  tao_boi integer REFERENCES users(id),
  tao_luc timestamptz NOT NULL DEFAULT now(),
  chay_luc timestamptz,
  cap_nhat_luc timestamptz NOT NULL DEFAULT now(),
  duyet_boi integer REFERENCES users(id),
  duyet_luc timestamptz,
  UNIQUE (project_id, kho_id)
);
CREATE INDEX IF NOT EXISTS agent_san_pham_tt ON agent_san_pham (trang_thai);
