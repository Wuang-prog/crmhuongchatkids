-- 28/09/2026 — TRỢ LÝ AI (chủ: "tạo trợ lý AI đọc tất cả tin nhắn khách, phân tích cách
-- trả lời, giọng điệu"). Ba việc: gợi ý câu trả lời trong Hộp thư, phân tích cách trả lời
-- của từng sale, tổng hợp câu khách hay hỏi → mẫu tin nhắn nhanh. Dùng Claude (Anthropic).

-- Cấu hình dùng chung (1 dòng): API key MÃ HOÁ (cùng cách giữ token ads) + GIỌNG ĐIỆU
-- đang dùng để gợi ý trả lời (lấy từ lần phân tích gần nhất, admin sửa tay được).
CREATE TABLE IF NOT EXISTS ai_cau_hinh (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  key_cipher text,
  giong_dieu text,
  cap_nhat_boi integer REFERENCES users(id),
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);

-- Một ĐỢT phân tích (30 ngày hội thoại của một job) — chạy nền qua Batches API, cron đẩy
-- từng bước: cho → dang_chay → tong_hop → xong | loi.
CREATE TABLE IF NOT EXISTS ai_phan_tich (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  trang_thai text NOT NULL DEFAULT 'cho',
  tu_ngay timestamptz NOT NULL,
  den_ngay timestamptz NOT NULL,
  batch_id text,
  so_hoi_thoai integer NOT NULL DEFAULT 0,
  so_yeu_cau integer NOT NULL DEFAULT 0,
  token_vao bigint NOT NULL DEFAULT 0,
  token_ra bigint NOT NULL DEFAULT 0,
  chi_phi_usd numeric(10, 4) NOT NULL DEFAULT 0,
  ket_qua jsonb,
  loi text,
  tao_boi integer REFERENCES users(id),
  tao_luc timestamptz NOT NULL DEFAULT now(),
  xong_luc timestamptz
);
CREATE INDEX IF NOT EXISTS ai_phan_tich_job_idx ON ai_phan_tich (project_id, tao_luc DESC);

-- Kết quả đọc TỪNG hội thoại của một đợt (bước "map") — gom lại ở bước tổng hợp.
CREATE TABLE IF NOT EXISTS ai_phan_tich_hoi_thoai (
  phan_tich_id integer NOT NULL REFERENCES ai_phan_tich(id) ON DELETE CASCADE,
  conversation_id integer NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  ket_qua jsonb NOT NULL,
  PRIMARY KEY (phan_tich_id, conversation_id)
);
