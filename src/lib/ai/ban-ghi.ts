/**
 * DỰNG BẢN GHI HỘI THOẠI cho trợ lý AI đọc (28/09/2026) — hàm thuần, không đụng CSDL.
 *
 * Đo 30 ngày (28/09): 16.018 hội thoại / 68.977 tin nhưng phần lớn là TIN GỬI HÀNG LOẠT
 * (CTKM gửi cho mọi khách, mỗi tin vài trăm chữ). Gửi nguyên cho AI là trả tiền đọc lại một
 * đoạn quảng cáo hàng nghìn lần — nên tin xuất hiện ở ≥ NGUONG_HANG_LOAT hội thoại được thay
 * bằng một dòng ngắn "[Tin gửi hàng loạt] …".
 */

export type TinBanGhi = {
  conversationId: number;
  tuKhach: boolean;
  noiDung: string | null;
  coDinhKem: boolean;
  guiLuc: Date;
  /** Tên nhân viên gửi qua CRM (tin gửi ngoài CRM không biết ai → "Shop"). */
  nhanVien: string | null;
};

export const NGUONG_HANG_LOAT = 15;
const DAI_TOI_DA_MOT_TIN = 600;

/** Khoá so trùng tin gửi hàng loạt: 120 ký tự đầu, gọn khoảng trắng, không phân biệt hoa. */
export function khoaHangLoat(s: string): string {
  return s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 120);
}

/** Tập khoá của các tin shop gửi hàng loạt (xuất hiện ở ≥ ngưỡng hội thoại khác nhau). */
export function timTinHangLoat(ds: TinBanGhi[], nguong = NGUONG_HANG_LOAT): Set<string> {
  const theoKhoa = new Map<string, Set<number>>();
  for (const t of ds) {
    if (t.tuKhach || !t.noiDung || t.noiDung.length < 40) continue;
    const k = khoaHangLoat(t.noiDung);
    let s = theoKhoa.get(k);
    if (!s) theoKhoa.set(k, (s = new Set()));
    s.add(t.conversationId);
  }
  const ra = new Set<string>();
  for (const [k, s] of theoKhoa) if (s.size >= nguong) ra.add(k);
  return ra;
}

/** Bỏ nửa emoji còn sót do cắt chuỗi giữa chừng: Anthropic từ chối cả yêu cầu nếu JSON có ký tự hỏng (05/11/2026). */
export function boKyTuHong(s: string): string {
  return s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
}

function gio(d: Date): string {
  // Giờ Việt Nam (UTC+7), dạng dd/MM HH:mm.
  const v = new Date(d.getTime() + 7 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(v.getUTCDate())}/${p(v.getUTCMonth() + 1)} ${p(v.getUTCHours())}:${p(v.getUTCMinutes())}`;
}

/** Một hội thoại → các dòng chữ theo thời gian cũ → mới. */
export function dungBanGhi(tin: TinBanGhi[], hangLoat: Set<string>): string {
  const dong: string[] = [];
  for (const t of [...tin].sort((a, b) => a.guiLuc.getTime() - b.guiLuc.getTime())) {
    const ai = t.tuKhach ? "Khách" : `Shop${t.nhanVien ? ` (${t.nhanVien})` : ""}`;
    let nd = (t.noiDung ?? "").replace(/\s+/g, " ").trim();
    if (!t.tuKhach && nd && hangLoat.has(khoaHangLoat(nd))) {
      nd = `[Tin gửi hàng loạt] ${nd.slice(0, 60)}…`;
    } else if (nd.length > DAI_TOI_DA_MOT_TIN) {
      nd = nd.slice(0, DAI_TOI_DA_MOT_TIN) + "…";
    }
    if (t.coDinhKem) nd = nd ? `${nd} [ảnh/tệp]` : "[ảnh/tệp]";
    if (!nd) continue;
    dong.push(`[${gio(t.guiLuc)}] ${ai}: ${nd}`);
  }
  return boKyTuHong(dong.join("\n"));
}

/**
 * THỜI GIAN PHẢN HỒI (phút) của shop cho từng lượt khách nhắn: tin khách đầu tiên của một
 * lượt → tin shop kế tiếp. Tính bằng máy (chính xác, không cần AI). Bỏ tin hàng loạt — đó
 * không phải trả lời.
 */
export function thoiGianPhanHoi(tin: TinBanGhi[], hangLoat: Set<string>): number[] {
  const ra: number[] = [];
  let choTu: Date | null = null;
  for (const t of [...tin].sort((a, b) => a.guiLuc.getTime() - b.guiLuc.getTime())) {
    if (t.tuKhach) {
      if (!choTu) choTu = t.guiLuc;
      continue;
    }
    if (t.noiDung && hangLoat.has(khoaHangLoat(t.noiDung))) continue;
    if (choTu) {
      ra.push(Math.max(0, (t.guiLuc.getTime() - choTu.getTime()) / 60_000));
      choTu = null;
    }
  }
  return ra;
}

export function trungVi(ds: number[]): number | null {
  if (ds.length === 0) return null;
  const s = [...ds].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Gói nhiều hội thoại vào một yêu cầu AI cho tới giới hạn ký tự / số hội thoại. */
export function goiTheoKichThuoc<T extends { banGhi: string }>(
  ds: T[],
  toiDaKyTu = 16_000,
  toiDaSo = 25,
): T[][] {
  const goi: T[][] = [];
  let hienTai: T[] = [];
  let kyTu = 0;
  for (const x of ds) {
    const dai = x.banGhi.length;
    if (hienTai.length > 0 && (kyTu + dai > toiDaKyTu || hienTai.length >= toiDaSo)) {
      goi.push(hienTai);
      hienTai = [];
      kyTu = 0;
    }
    hienTai.push(x);
    kyTu += dai;
  }
  if (hienTai.length) goi.push(hienTai);
  return goi;
}
