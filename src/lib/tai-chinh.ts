/**
 * TÀI CHÍNH TẠM TÍNH — phần THUẦN (test ở tai-chinh.test.ts). 25/09/2026, chủ yêu cầu:
 * "doanh thu / chi phí PR tính theo %", "lợi nhuận tạm tính", "tab marketing-chi phí:
 * nhập ads, KOL, mua đồ văn phòng phẩm, tiền nhà, tiền điện nước".
 *
 * LỢI NHUẬN TẠM TÍNH = doanh thu − giá vốn (% khai ở tab chi phí) − chi phí PR − chi phí
 * vận hành. "Tạm tính" vì giá vốn là một TỈ LỆ ước chứ không phải giá nhập từng đơn (Nhanh
 * không lưu giá nhập đáng tin: avgCost = đúng giá bán), và chưa trừ phí ship/COD của hãng.
 */

export type LoaiChiPhi =
  | "ads_meta"
  | "ads_shopee"
  | "ads_tiktok"
  | "ads_web"
  | "ads"
  | "kol"
  | "van_phong_pham"
  | "tien_nha"
  | "dien_nuoc"
  | "khac";

/** pr = chi phí kéo khách (tính vào "% chi phí PR"); van_hanh = chi phí nuôi bộ máy. */
export const LOAI_CHI_PHI: { loai: LoaiChiPhi; nhan: string; nhom: "pr" | "van_hanh" }[] = [
  // 02/10/2026 — quảng cáo theo KÊNH (chủ yêu cầu). Meta nhập tay THAY cho số Meta tự lấy
  // (không cộng cả hai — xem tinhTaiChinh).
  { loai: "ads_meta", nhan: "Quảng cáo Meta / Facebook", nhom: "pr" },
  { loai: "ads_shopee", nhan: "Quảng cáo Shopee", nhom: "pr" },
  { loai: "ads_tiktok", nhan: "Quảng cáo TikTok", nhom: "pr" },
  { loai: "ads_web", nhan: "Quảng cáo Web", nhom: "pr" },
  { loai: "ads", nhan: "Quảng cáo khác", nhom: "pr" },
  { loai: "kol", nhan: "KOL / KOC", nhom: "pr" },
  { loai: "van_phong_pham", nhan: "Văn phòng phẩm", nhom: "van_hanh" },
  { loai: "tien_nha", nhan: "Tiền nhà", nhom: "van_hanh" },
  { loai: "dien_nuoc", nhan: "Điện nước", nhom: "van_hanh" },
  { loai: "khac", nhan: "Khác", nhom: "van_hanh" },
];

/**
 * NGUỒN PAGE của khoản chi (16/10/2026 — chủ: "thêm nguồn page nào Kids - Mommy hay Kids by HC").
 * Bắt buộc với chi phí PR (ads, KOL); vận hành được để "Chung".
 */
/**
 * 13/11/2026 — chủ: "Kids - Mommy tách riêng ra". Job HCMAB có 3 page Facebook (channel_accounts): Hương Chất Kids (nguồn Nhanh KT),
 * Hương Chất - Mommy And Baby (KM), Kids by Hương Chất. Giá trị cũ "Kids - Mommy" (gộp 2 page đầu) vẫn đọc được — PAGE_GOP_CU — nhưng
 * không chọn được cho khoản mới; admin / QL đổi page từng khoản cũ ở sổ.
 */
export const PAGE_CHI_PHI = ["Hương Chất Kids", "Mommy And Baby", "Kids by HC", "Website"] as const;
/** Page Facebook — quảng cáo Meta chỉ chọn một trong ba (12/11/2026: thêm "Website" cho ads Web / chi phí web). */
export const PAGE_FB = ["Hương Chất Kids", "Mommy And Baby", "Kids by HC"] as const;
/** Giá trị cũ trước 13/11/2026, gộp Hương Chất Kids + Mommy And Baby. */
export const PAGE_GOP_CU = "Kids - Mommy";

/** Page hợp lệ cho loại chi phí: Meta phải là page Facebook; loại khác chọn page nào cũng được hoặc để trống. */
export function pageHopLe(loai: string, page: string): boolean {
  if (loai === "ads_meta") return (PAGE_FB as readonly string[]).includes(page);
  return page === "" || laPageChiPhi(page);
}

export function laPageChiPhi(v: unknown): v is (typeof PAGE_CHI_PHI)[number] {
  return (PAGE_CHI_PHI as readonly unknown[]).includes(v);
}

/**
 * Loại chi phí BẮT BUỘC chọn nguồn page (22/10/2026): chỉ quảng cáo Meta/Facebook — Kids - Mommy /
 * Kids by HC là page Facebook. Ads Shopee/TikTok/Web, KOL không gắn page (được để Chung).
 */
export function canChonPage(loai: string): boolean {
  return loai === "ads_meta";
}

export function laChiPhiPr(loai: string): boolean {
  return LOAI_CHI_PHI.some((l) => l.loai === loai && l.nhom === "pr");
}

export function laLoaiChiPhi(v: unknown): v is LoaiChiPhi {
  return LOAI_CHI_PHI.some((l) => l.loai === v);
}

export function nhanLoaiChiPhi(loai: string): string {
  return LOAI_CHI_PHI.find((l) => l.loai === loai)?.nhan ?? loai;
}

export type TongChiPhi = {
  /** Chi tiêu Meta tự lấy; null = không lấy được (chưa nối / Meta lỗi) — KHÁC 0. */
  adsMeta: number | null;
  /** Cộng dồn theo loại từ sổ nhập tay. */
  theoLoai: Partial<Record<LoaiChiPhi, number>>;
};

export type KetQuaTaiChinh = {
  doanhThu: number;
  chiPhiPr: number;
  chiPhiVanHanh: number;
  phiSan: number;
  tongChiPhi: number;
  /** null khi chưa khai % giá vốn. */
  giaVon: number | null;
  loiNhuan: number;
  /** Chi phí PR ÷ doanh thu (%); null khi chưa có doanh thu. */
  tiLePr: number | null;
  /** Lợi nhuận ÷ doanh thu (%); null khi chưa có doanh thu. */
  bienLoiNhuan: number | null;
  /** Các lý do con số chưa đủ tin — hiện ngay dưới số, không giấu. */
  canhBao: string[];
};

const pct = (tu: number, mau: number) =>
  mau > 0 ? Math.round((tu / mau) * 1000) / 10 : null;

export function tinhTaiChinh(v: {
  doanhThu: number;
  giaVonPhanTram: number | null;
  chiPhi: TongChiPhi;
  /** Phí sàn của đơn Shopee đã tính trong doanh thu (04/11/2026) — doanh thu gồm Shopee thì phải trừ. */
  phiSan?: number;
}): KetQuaTaiChinh {
  // META: nhập tay ở sổ (ads_meta) thì DÙNG SỐ NHẬP TAY, bỏ số tự lấy qua API — cùng một
  // khoản tiền, cộng cả hai là chi phí gấp đôi (02/10/2026).
  const metaTay = (v.chiPhi.theoLoai.ads_meta ?? 0) > 0;
  let pr = metaTay ? 0 : (v.chiPhi.adsMeta ?? 0);
  let vanHanh = 0;
  for (const l of LOAI_CHI_PHI) {
    const so = v.chiPhi.theoLoai[l.loai] ?? 0;
    if (l.nhom === "pr") pr += so;
    else vanHanh += so;
  }
  const giaVon =
    v.giaVonPhanTram == null ? null : Math.round((v.doanhThu * v.giaVonPhanTram) / 100);
  const tong = pr + vanHanh;
  const phiSan = Math.max(0, v.phiSan ?? 0);
  const loiNhuan = v.doanhThu - (giaVon ?? 0) - tong - phiSan;

  const canhBao: string[] = [];
  if (v.giaVonPhanTram == null)
    canhBao.push("Chưa khai % giá vốn — lợi nhuận đang CHƯA trừ tiền hàng, sẽ cao hơn thật.");
  if (v.chiPhi.adsMeta == null && !metaTay)
    canhBao.push("Không lấy được chi tiêu quảng cáo Meta — chi phí PR đang thiếu phần ads.");

  return {
    doanhThu: v.doanhThu,
    chiPhiPr: pr,
    chiPhiVanHanh: vanHanh,
    phiSan,
    tongChiPhi: tong,
    giaVon,
    loiNhuan,
    tiLePr: pct(pr, v.doanhThu),
    bienLoiNhuan: pct(loiNhuan, v.doanhThu),
    canhBao,
  };
}
