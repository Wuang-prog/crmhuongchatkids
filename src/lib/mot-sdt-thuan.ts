// ════════════════════════════════════════════════════════════════════════════
// MỘT SĐT = MỘT HỒ SƠ (08/11/2026 — chủ: "1 sđt có thể lên đc 2 nguồn: web và page … khi chuyển về
// chăm sóc sẽ thành 2 người chăm"). Phần THUẦN (không DB) để kiểm thử: ai đang giữ khách, khách
// quay lại thì làm gì. Chủ chọn: GIỮ NGƯỜI ĐANG CHĂM + báo họ; không ai giữ thì về hàng chờ.
// ════════════════════════════════════════════════════════════════════════════

export type HoSoGiu = {
  status: string;
  assignedTo: number | null;
  saleConLam: boolean;
  resaleUserId: number | null;
  cskhConLam: boolean;
};

/** Trạng thái mà sale còn đang làm khách (bỏ = sale đã buông; lên đơn = chuyển sang chăm sóc). */
const SALE_DANG_LAM = new Set(["moi", "dang_goi", "hen_lai", "chot"]);

export type QuyetDinhNoi = {
  /** Người đang giữ khách — được báo. */
  nguoiGiu: number[];
  saleGiu: boolean;
  cskhGiu: boolean;
  /** Không ai giữ, khách chưa mua → đưa về hàng chờ chia. */
  veHangCho: boolean;
  /** Không ai giữ, khách đã mua → gắn thẻ "Khách cũ quay lại" + báo QL chia chăm sóc. */
  khachCuQuayLai: boolean;
};

export function quyetDinhNoi(h: HoSoGiu): QuyetDinhNoi {
  const saleGiu = h.assignedTo != null && h.saleConLam && SALE_DANG_LAM.has(h.status);
  const cskhGiu = h.resaleUserId != null && h.cskhConLam;
  const nguoiGiu = [...new Set([saleGiu ? h.assignedTo! : null, cskhGiu ? h.resaleUserId! : null].filter((x): x is number => x != null))];
  const khongAi = nguoiGiu.length === 0;
  return {
    nguoiGiu,
    saleGiu,
    cskhGiu,
    veHangCho: khongAi && ["bo", "moi", "dang_goi", "hen_lai"].includes(h.status),
    khachCuQuayLai: khongAi && ["chot", "len_don"].includes(h.status),
  };
}

export type UngVien = { id: number; coNguoiGiu: boolean; coDon: boolean; taoLuc: Date };

/** Hồ sơ CHÍNH khi một SĐT có nhiều hồ sơ: có người giữ → có đơn → cũ nhất. */
export function chonHoSoChinh<T extends UngVien>(ds: T[]): T | null {
  if (!ds.length) return null;
  return [...ds].sort(
    (a, b) =>
      Number(b.coNguoiGiu) - Number(a.coNguoiGiu) ||
      Number(b.coDon) - Number(a.coDon) ||
      a.taoLuc.getTime() - b.taoLuc.getTime() ||
      a.id - b.id,
  )[0];
}

export const THE_KHACH_CU_QUAY_LAI = "Khách cũ quay lại";
