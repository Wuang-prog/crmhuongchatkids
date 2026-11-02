/**
 * LÝ DO PHIẾU NHẬP TAY (02/11/2026, kho/actions.ts nhapKhoTayPhieu). `am` = lý do XUẤT / giảm tồn → ghi số âm,
 * chỉ admin (giữ quy tắc giảm tồn chỉ admin). Dùng chung cho client và server.
 */
export const LY_DO_NHAP_TAY = {
  hang_ve: { ten: "Nhập hàng về", am: false },
  kiem_ke: { ten: "Kiểm kê bù thiếu", am: false },
  doi_tra: { ten: "Khách đổi / trả hàng", am: false },
  khac_cong: { ten: "Khác (cộng)", am: false },
  hong_huy: { ten: "Xuất huỷ / hỏng / hết hạn", am: true },
  noi_bo: { ten: "Xuất tặng / dùng nội bộ / mẫu", am: true },
  kiem_ke_giam: { ten: "Kiểm kê thừa (giảm)", am: true },
} as const;

export type LyDoNhapTay = keyof typeof LY_DO_NHAP_TAY;
