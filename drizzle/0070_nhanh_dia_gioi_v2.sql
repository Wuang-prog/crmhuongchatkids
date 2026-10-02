-- 02/10/2026 — ĐỊA CHỈ 2 CẤP (Tỉnh/TP → Phường/Xã, sau sáp nhập 2025) như trên Nhanh (chủ:
-- "fix thêm phần kéo chọn Địa chỉ 2 cấp như trên Nhanh"). Bộ mã Nhanh locationVersion "v2"
-- (34 tỉnh, ~3.300 phường/xã) — KHÁC bộ mã 3 cấp cũ ở nhanh_locations. Đồng bộ từ
-- /v3.0/shipping/location (lib/dia-gioi-v2.ts).
CREATE TABLE IF NOT EXISTS nhanh_dia_gioi_v2 (
  ward_id integer PRIMARY KEY,
  ward text NOT NULL,
  city_id integer NOT NULL,
  city text NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nhanh_dia_gioi_v2_city_idx ON nhanh_dia_gioi_v2 (city_id);
