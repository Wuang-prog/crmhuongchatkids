/**
 * HỒ SƠ CÁ NHÂN NHÂN VIÊN — phần THUẦN (23/10/2026 — chủ: "tạo cho các tài khoản sale profile ghi ngày
 * tháng năm sinh, địa chỉ, số cccd nhé (để sale điền vào)"). Test: ho-so-ca-nhan.test.ts.
 */

export type HoSoCaNhan = { ngaySinh: string; diaChi: string; cccd: string };

/** Chỉ giữ chữ số. CCCD gắn chip 12 số; CMND cũ 9 số vẫn nhận. */
export function chuanCccd(v: string): string {
  return (v ?? "").replace(/\D/g, "");
}

export function kiemHoSo(input: Partial<HoSoCaNhan>, homNay = new Date()): { ok: true; hoSo: HoSoCaNhan } | { ok: false; loi: string } {
  const ngaySinh = String(input.ngaySinh ?? "").trim();
  const diaChi = String(input.diaChi ?? "").trim().replace(/\s+/g, " ").slice(0, 300);
  const cccd = chuanCccd(String(input.cccd ?? ""));
  if (ngaySinh) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ngaySinh) || Number.isNaN(Date.parse(`${ngaySinh}T00:00:00Z`)))
      return { ok: false, loi: "Ngày sinh không hợp lệ (dd/mm/yyyy)." };
    const tuoi = homNay.getUTCFullYear() - Number(ngaySinh.slice(0, 4));
    if (tuoi < 15 || tuoi > 80) return { ok: false, loi: "Năm sinh không hợp lý — kiểm tra lại." };
  }
  if (cccd && cccd.length !== 12 && cccd.length !== 9) return { ok: false, loi: "Số CCCD phải đủ 12 số (CMND cũ 9 số)." };
  return { ok: true, hoSo: { ngaySinh, diaChi, cccd } };
}

/** Che số CCCD khi chỉ cần biết "đã có": 001203****78. */
export function cheCccd(cccd: string): string {
  const s = chuanCccd(cccd);
  if (s.length < 6) return s ? "****" : "";
  return `${s.slice(0, 6)}${"*".repeat(s.length - 8)}${s.slice(-2)}`;
}

/** Đủ 3 mục chưa (để admin thấy ai còn thiếu). */
export function hoSoDu(h: { ngaySinh: string | null; diaChi: string | null; coCccd: boolean }): boolean {
  return Boolean(h.ngaySinh && h.diaChi?.trim() && h.coCccd);
}
