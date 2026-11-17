-- KIẾN THỨC SỨC KHOẺ TRẺ EM (17/11/2026 — chủ: SIMI "tổng hợp các nguồn thông tin về chăm sóc sức khoẻ cho trẻ em, tăng chiều cao,
-- cân nặng và đề kháng để đưa ra lời khuyên phù hợp cho sale tư vấn"). Chủ chốt: AI (Fable 5.2 + tìm web trang y tế uy tín) SOẠN
-- BÀI kèm nguồn, CHỈ ADMIN duyệt, SIMI chỉ dùng bài đã duyệt. Dùng chung mọi job (kiến thức chung, không gắn sản phẩm).
CREATE TABLE IF NOT EXISTS kien_thuc_suc_khoe (
  id serial PRIMARY KEY,
  chu_de text NOT NULL,
  do_tuoi text NOT NULL DEFAULT '',
  tieu_de text NOT NULL DEFAULT '',
  yeu_cau text NOT NULL DEFAULT '',
  noi_dung text NOT NULL DEFAULT '',
  nguon jsonb NOT NULL DEFAULT '[]'::jsonb,
  trang_thai text NOT NULL DEFAULT 'dang_soan',
  loi text,
  model text,
  so_lan_tim integer NOT NULL DEFAULT 0,
  chi_phi_usd numeric(10, 4) NOT NULL DEFAULT 0,
  tao_boi integer REFERENCES users(id),
  tao_luc timestamptz NOT NULL DEFAULT now(),
  duyet_boi integer REFERENCES users(id),
  duyet_luc timestamptz,
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS kien_thuc_suc_khoe_tt_idx ON kien_thuc_suc_khoe (trang_thai);
