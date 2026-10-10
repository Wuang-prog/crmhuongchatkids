/**
 * HOÀN TIỀN — phần THUẦN (10/10/2026, test ở hoan-tien-thuan.test.ts). Xem lib/hoan-tien.ts.
 *
 * Quy trình (chủ): Sale gửi → Kho xác nhận đã nhận hàng hoàn → Kế toán xác nhận → Admin chi
 * trả. Chỉ hoàn tiền (không có hàng hoàn) thì BỎ bước Kho.
 */

export const TRANG_THAI_HT = {
  cho_kho: { nhan: "Chờ kho nhận hàng", mau: "bg-amber-500/12 text-amber-700 dark:text-amber-300" },
  cho_ke_toan: { nhan: "Chờ kế toán xác nhận", mau: "bg-sky-500/12 text-sky-700 dark:text-sky-300" },
  cho_chi_tra: { nhan: "Chờ chi trả", mau: "bg-violet-500/12 text-violet-700 dark:text-violet-300" },
  da_chi_tra: { nhan: "Đã chi trả", mau: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300" },
  tu_choi: { nhan: "Bị từ chối", mau: "bg-rose-500/12 text-rose-700 dark:text-rose-300" },
  huy: { nhan: "Đã huỷ", mau: "bg-muted text-muted-foreground" },
} as const;
export type TrangThaiHt = keyof typeof TRANG_THAI_HT;

/** Vai trò được GỬI yêu cầu hoàn tiền. */
export const VAI_TRO_GUI_HT = ["admin", "ql", "sale", "resale", "cskh", "sale_page"] as const;
/** Vai trò vào trang Hoàn tiền (gửi + duyệt). */
export const VAI_TRO_HT = [...VAI_TRO_GUI_HT, "kho", "ke_toan"] as const;

export const trangThaiDau = (coHangHoan: boolean): TrangThaiHt => (coHangHoan ? "cho_kho" : "cho_ke_toan");

/** Bước DUYỆT ở trạng thái này: ai làm, bấm xong sang trạng thái nào. null = không còn bước duyệt. */
export function buocDuyet(tt: TrangThaiHt): { vaiTro: "kho" | "ke_toan" | "admin"; nut: string; sau: TrangThaiHt } | null {
  if (tt === "cho_kho") return { vaiTro: "kho", nut: "Đã nhận hàng hoàn", sau: "cho_ke_toan" };
  if (tt === "cho_ke_toan") return { vaiTro: "ke_toan", nut: "Kế toán xác nhận", sau: "cho_chi_tra" };
  if (tt === "cho_chi_tra") return { vaiTro: "admin", nut: "Đã chi trả", sau: "da_chi_tra" };
  return null;
}

/** Người có vai trò `role` có duyệt / từ chối được bước hiện tại không (admin làm thay mọi bước). */
export function duocDuyet(role: string, tt: TrangThaiHt): boolean {
  const b = buocDuyet(tt);
  if (!b) return false;
  return role === "admin" || role === b.vaiTro;
}

/** Người gửi huỷ được khi CHƯA ai duyệt bước nào. */
export function duocHuy(
  y: { trangThai: TrangThaiHt; taoBoi: number; khoLuc: string | null; keToanLuc: string | null },
  userId: number,
): boolean {
  return (
    y.taoBoi === userId &&
    (y.trangThai === "cho_kho" || y.trangThai === "cho_ke_toan") &&
    !y.khoLuc &&
    !y.keToanLuc
  );
}
