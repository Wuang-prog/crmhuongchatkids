/**
 * CHIẾN DỊCH RESALE — phần THUẦN (08/10/2026, test ở chien-dich-resale-thuan.test.ts).
 * Xem lib/chien-dich-resale.ts.
 */

export const TRANG_THAI_CD = {
  chua_lien_he: { nhan: "Chưa liên hệ", mau: "bg-muted text-muted-foreground" },
  da_nhan: { nhan: "Đã nhắn", mau: "bg-sky-500/12 text-sky-700 dark:text-sky-300" },
  da_goi: { nhan: "Đã gọi", mau: "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300" },
  tra_loi: { nhan: "Khách trả lời", mau: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300" },
  hen_lai: { nhan: "Hẹn lại", mau: "bg-amber-500/12 text-amber-700 dark:text-amber-300" },
  khong_lien_lac: { nhan: "Không liên lạc được", mau: "bg-zinc-500/12 text-zinc-600 dark:text-zinc-300" },
  tu_choi: { nhan: "Từ chối nhận tin", mau: "bg-rose-500/12 text-rose-700 dark:text-rose-300" },
} as const;
export type TrangThaiCd = keyof typeof TRANG_THAI_CD;
export const laTrangThaiCd = (v: unknown): v is TrangThaiCd => typeof v === "string" && v in TRANG_THAI_CD;

export const BIEN_MAU = ["{ten}", "{san_pham}", "{so_ngay}", "{nguoi_gui}"] as const;

export const MAU_TIN_MAC_DINH =
  "Chị {ten} ơi, em là {nguoi_gui} bên Hương Chất Kids ạ. Bé dùng {san_pham} được {so_ngay} ngày rồi, bé hợp không chị? " +
  "Nếu sắp hết chị nhắn em giữ suất, em gửi kèm ưu đãi khách cũ cho chị nhé!";

/** "Nguyễn Thị Hoa" → "Hoa" (gọi tên cho thân). Tên một chữ / rỗng → giữ / "chị". */
export function tenGoi(ten: string): string {
  const t = ten.trim().split(/\s+/).filter(Boolean);
  return t.length ? t[t.length - 1] : "";
}

/** Điền biến vào mẫu. Biến không có giá trị → bỏ trống gọn (không để lại "{...}"). */
export function dienMauTin(
  mau: string,
  v: { ten?: string | null; sanPham?: string | null; soNgay?: number | null; nguoiGui?: string | null },
): string {
  return mau
    .replaceAll("{ten}", v.ten ? tenGoi(v.ten) : "")
    .replaceAll("{san_pham}", (v.sanPham ?? "").trim() || "sản phẩm")
    .replaceAll("{so_ngay}", v.soNgay != null && v.soNgay >= 0 ? String(v.soNgay) : "")
    .replaceAll("{nguoi_gui}", (v.nguoiGui ?? "").trim() || "{nguoi_gui}")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Chia khách cho người phụ trách: giữ người đang chăm khách nếu họ có trong danh sách được
 * chọn, còn lại chia vòng tròn (ít việc nhất trước) cho cân.
 */
export function chiaKhach(
  ds: { leadId: number; dangCham: number | null }[],
  nguoi: number[],
): Map<number, number | null> {
  const ra = new Map<number, number | null>();
  if (nguoi.length === 0) {
    for (const k of ds) ra.set(k.leadId, null);
    return ra;
  }
  const dem = new Map(nguoi.map((u) => [u, 0]));
  const conLai: number[] = [];
  for (const k of ds) {
    if (k.dangCham != null && dem.has(k.dangCham)) {
      ra.set(k.leadId, k.dangCham);
      dem.set(k.dangCham, dem.get(k.dangCham)! + 1);
    } else conLai.push(k.leadId);
  }
  for (const id of conLai) {
    let chon = nguoi[0];
    for (const u of nguoi) if (dem.get(u)! < dem.get(chon)!) chon = u;
    ra.set(id, chon);
    dem.set(chon, dem.get(chon)! + 1);
  }
  return ra;
}
