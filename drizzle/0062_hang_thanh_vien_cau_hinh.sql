-- Hạng thành viên do admin chỉnh (30/09/2026). Ngưỡng mới chủ chốt:
-- Silver 5–20tr · Gold 20–40tr · Diamond 40–100tr · Platinum từ 100tr.
CREATE TABLE IF NOT EXISTS hang_thanh_vien_cau_hinh (
  id integer PRIMARY KEY DEFAULT 1,
  ds jsonb NOT NULL,
  cap_nhat_boi integer REFERENCES users(id),
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);
INSERT INTO hang_thanh_vien_cau_hinh (id, ds) VALUES (1, '[
  {"khoa":"platinum","ten":"Platinum","tu":100000000,"giam":15,"mau":"platinum"},
  {"khoa":"diamond","ten":"Diamond","tu":40000000,"giam":12,"mau":"diamond"},
  {"khoa":"gold","ten":"Gold","tu":20000000,"giam":10,"mau":"gold"},
  {"khoa":"silver","ten":"Silver","tu":5000000,"giam":5,"mau":"silver"}
]'::jsonb) ON CONFLICT (id) DO NOTHING;
