/**
 * TIẾN ĐỘ MỤC TIÊU THÁNG — thuần, test được (18/09/2026).
 *
 * Mọi mốc ngày theo GIỜ VIỆT NAM: "hôm nay" của chủ là ngày VN, không phải UTC của
 * máy chủ (23h VN vẫn là hôm nay, chưa sang ngày mai).
 */

/** "YYYY-MM" của một mốc thời gian theo giờ VN. */
export function thangVnCua(now: number | Date = Date.now()): string {
  const t = typeof now === "number" ? now : now.getTime();
  const vn = new Date(t + 7 * 3_600_000);
  return `${vn.getUTCFullYear()}-${String(vn.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function laThangHopLe(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

/** Số ngày của tháng "YYYY-MM". */
export function soNgayCuaThang(thang: string): number {
  const [y, m] = thang.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Ngày (1..31) hôm nay theo giờ VN. */
export function ngayVnCua(now: number | Date = Date.now()): number {
  const t = typeof now === "number" ? now : now.getTime();
  return new Date(t + 7 * 3_600_000).getUTCDate();
}

/** N tháng gần nhất (mới → cũ), tính cả tháng hiện tại — cho ô chọn tháng. */
export function danhSachThang(n: number, now: number | Date = Date.now()): string[] {
  const t = typeof now === "number" ? now : now.getTime();
  const vn = new Date(t + 7 * 3_600_000);
  let y = vn.getUTCFullYear();
  let m = vn.getUTCMonth() + 1;
  const ra: string[] = [];
  for (let i = 0; i < n; i++) {
    ra.push(`${y}-${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return ra;
}

export function nhanThang(thang: string): string {
  const [y, m] = thang.split("-");
  return `${m}/${y}`;
}

export type TienDoThang = {
  thang: string;
  laThangHienTai: boolean;
  soNgayThang: number;
  /** Số ngày đã trôi qua tính cả hôm nay (tháng cũ = cả tháng; tháng tương lai = 0). */
  ngayDaQua: number;
  ngayConLai: number;
  daDat: number;
  mucTieu: number | null;
  /** % đạt so với mục tiêu (0–…, không kẹp 100 — vượt thì hiện vượt). null = chưa đặt. */
  phanTram: number | null;
  /** Mục tiêu ÷ số ngày trong tháng — nhịp cần giữ mỗi ngày. */
  canMoiNgay: number | null;
  /** (Mục tiêu − đã đạt) ÷ ngày còn lại — nhịp phải chạy từ nay để về đích; 0 khi đã đủ. */
  conLaiMoiNgay: number | null;
  /** Đã đạt ÷ ngày đã qua — nhịp thực tế. */
  thucTeMoiNgay: number;
  /** Nhịp thực tế × số ngày tháng — nếu giữ nhịp thì cuối tháng về đâu. */
  duKienCuoiThang: number;
};

export function tinhTienDoThang(v: {
  thang: string;
  daDat: number;
  mucTieu: number | null;
  now?: number | Date;
}): TienDoThang {
  const now = v.now ?? Date.now();
  const nowMs = typeof now === "number" ? now : now.getTime();
  const soNgayThang = soNgayCuaThang(v.thang);
  const thangNay = thangVnCua(nowMs);
  const laThangHienTai = v.thang === thangNay;
  let ngayDaQua: number;
  if (laThangHienTai) ngayDaQua = ngayVnCua(nowMs);
  else ngayDaQua = v.thang < thangNay ? soNgayThang : 0;
  const ngayConLai = Math.max(0, soNgayThang - ngayDaQua);
  const daDat = Math.max(0, v.daDat || 0);
  const mucTieu = v.mucTieu != null && v.mucTieu > 0 ? v.mucTieu : null;
  const phanTram = mucTieu ? Math.round((daDat / mucTieu) * 1000) / 10 : null;
  const canMoiNgay = mucTieu ? Math.round(mucTieu / soNgayThang) : null;
  const conLaiMoiNgay =
    mucTieu && laThangHienTai
      ? ngayConLai > 0
        ? Math.max(0, Math.round((mucTieu - daDat) / ngayConLai))
        : Math.max(0, mucTieu - daDat)
      : null;
  const thucTeMoiNgay = ngayDaQua > 0 ? Math.round(daDat / ngayDaQua) : 0;
  return {
    thang: v.thang,
    laThangHienTai,
    soNgayThang,
    ngayDaQua,
    ngayConLai,
    daDat,
    mucTieu,
    phanTram,
    canMoiNgay,
    conLaiMoiNgay,
    thucTeMoiNgay,
    duKienCuoiThang: thucTeMoiNgay * soNgayThang,
  };
}
