-- Bảng lương (02/11/2026, chủ chốt): lợi nhuận TLS = doanh thu TLS − giá vốn − lương − chi phí (nhập tay nếu có).
-- Dòng Telesale chưa gắn tài khoản → 4% tính trên DOANH THU NGUỒN TLsale (CRM tự lấy). Chỉ đổi khi công thức
-- vẫn đúng bản gieo ở 0097 (admin chưa sửa tay).
UPDATE luong_nhan_su
SET cong_thuc = '[{"loai":"pt_doanh_thu_nguon","pt":4,"nguon":"TLsale"},{"loai":"pt_loi_nhuan_nguon","pt":20,"nguon":"TLsale"}]'::jsonb,
    ghi_chu = '4% doanh thu nguồn TLsale + 20% lợi nhuận TLS (DT − giá vốn − lương − chi phí)',
    updated_at = now()
WHERE ten = 'Telesale (Resale)'
  AND cong_thuc = '[{"loai":"pt_doanh_thu","pt":4},{"loai":"pt_loi_nhuan_nguon","pt":20,"nguon":"TLsale"}]'::jsonb;
