-- 14/10/2026 — TAB PHẠT (chủ: "Thêm cho tôi tab Phạt trong phần vận hành để tôi có thể trừ điểm
-- nhân sự nếu làm công việc không tốt. Có phần ghi lý do"). Cùng đơn vị điểm với Thưởng
-- (1 điểm = 1.000₫, lib/thuong.ts): điểm còn lại = thưởng − phạt. Theo JOB. Chỉ admin ghi / xoá.
CREATE TABLE IF NOT EXISTS diem_phat (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects(id),
  user_id integer NOT NULL REFERENCES users(id),
  diem integer NOT NULL CHECK (diem > 0 AND diem <= 100000000),
  -- Nhóm lỗi (chọn nhanh) + lý do chi tiết
  loai text,
  ly_do text NOT NULL,
  created_by integer NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS diem_phat_nguoi_idx ON diem_phat (project_id, user_id, created_at DESC);
