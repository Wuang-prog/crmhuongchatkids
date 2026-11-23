-- THÔNG BÁO ĐƠN MỚI CHO ADMIN (23/11/2026 — chủ: "các đơn lên CRM từ các tài khoản khác sẽ được thông báo cho tài khoản admin qua
-- CRM trên điện thoại và máy tính"). Cột bật / tắt loại thông báo mới, mặc định bật.
ALTER TABLE thong_bao_cai_dat ADD COLUMN IF NOT EXISTS don_moi boolean NOT NULL DEFAULT true;
