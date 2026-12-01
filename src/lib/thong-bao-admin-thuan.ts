/**
 * THÔNG BÁO TỪ ADMIN (01/12/2026 — chủ: "tài khoản admin có thể viết thông báo tới các tài khoản của sale. Thông báo
 * hiện ở máy nếu sale bật thông báo trên app, và hiển thị ngay trên đầu khi sale bắt đầu vào CRM, tồn tại khoảng 5p").
 * Phần thuần (có test): kiểm nội dung + tính thời gian còn hiện.
 */
export const TIEU_DE_TOI_DA = 100;
export const NOI_DUNG_TOI_DA = 1500;
export const PHUT_HIEN_MAC_DINH = 5;
/** Người nhận chưa mở CRM trong ngần này ngày thì thôi không hiện nữa (tin đã cũ). */
export const NGAY_CON_HAN = 3;
export const VAI_TRO_SALE = ["sale", "resale", "cskh", "sale_page"] as const;

export function kiemThongBao(v: { tieuDe: unknown; noiDung: unknown; phut: unknown; userIds: unknown }):
  | { ok: true; tieuDe: string; noiDung: string; phut: number; userIds: number[] }
  | { ok: false; loi: string } {
  const tieuDe = String(v.tieuDe ?? "").replace(/\s+/g, " ").trim();
  const noiDung = String(v.noiDung ?? "").replace(/\r\n/g, "\n").trim();
  const phut = Math.round(Number(v.phut ?? PHUT_HIEN_MAC_DINH));
  const userIds = [...new Set((Array.isArray(v.userIds) ? v.userIds : []).map(Number).filter((x) => Number.isInteger(x) && x > 0))];
  if (!tieuDe) return { ok: false, loi: "Chưa có tiêu đề." };
  if (tieuDe.length > TIEU_DE_TOI_DA) return { ok: false, loi: `Tiêu đề tối đa ${TIEU_DE_TOI_DA} ký tự.` };
  if (!noiDung) return { ok: false, loi: "Chưa có nội dung." };
  if (noiDung.length > NOI_DUNG_TOI_DA) return { ok: false, loi: `Nội dung tối đa ${NOI_DUNG_TOI_DA} ký tự.` };
  if (!Number.isFinite(phut) || phut < 1 || phut > 120) return { ok: false, loi: "Thời gian hiện từ 1 đến 120 phút." };
  if (!userIds.length) return { ok: false, loi: "Chưa chọn người nhận." };
  if (userIds.length > 500) return { ok: false, loi: "Tối đa 500 người một lần." };
  return { ok: true, tieuDe, noiDung, phut, userIds };
}

/** Còn hiện bao lâu (ms) kể từ lần đầu người nhận thấy; ≤ 0 = hết. */
export function conHienMs(xemLuc: Date, phut: number, bayGio: Date): number {
  return xemLuc.getTime() + phut * 60_000 - bayGio.getTime();
}
