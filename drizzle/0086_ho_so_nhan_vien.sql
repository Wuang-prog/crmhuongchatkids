-- 23/10/2026 — HỒ SƠ CÁ NHÂN NHÂN VIÊN (chủ: "tạo cho các tài khoản sale profile ghi ngày tháng năm sinh,
-- địa chỉ, số cccd nhé (để sale điền vào)"). Nhân viên tự điền ở menu tài khoản; chỉ chính người đó +
-- admin xem. Số CCCD MÃ HOÁ AES-GCM (lib/crypto.ts) — không lưu chữ thường.
ALTER TABLE users ADD COLUMN IF NOT EXISTS ngay_sinh date;
ALTER TABLE users ADD COLUMN IF NOT EXISTS dia_chi text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS cccd_cipher text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS ho_so_luc timestamptz;
