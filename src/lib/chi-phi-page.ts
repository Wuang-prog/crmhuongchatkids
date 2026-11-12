import { LOAI_CHI_PHI, PAGE_GOP_CU, type LoaiChiPhi } from "@/lib/tai-chinh";

// ════════════════════════════════════════════════════════════════════════════
// CHI PHÍ THEO PAGE — phần THUẦN (12/11/2026, test ở chi-phi-page.test.ts). Chủ: "tách chi phí quảng cáo Meta Kids và Mommy riêng
// biệt · tải file Excel · lọc chi phí theo từng page (Kids, Mommy, Website)"; 13/11/2026: "Kids - Mommy tách riêng ra".
//   · Khoản nhập tay: page = cột nguon_page; "Quảng cáo Web" chưa chọn page tính là Website. "Kids - Mommy" = giá trị cũ gộp 2 page.
//   · Meta tự lấy: page theo TIỀN TỐ TÊN campaign (quy ước "<VIẾT TẮT PAGE> - …", skill them-job-moi): KBHC = Kids by HC,
//     HCMAB = Mommy And Baby. Hương Chất Kids chưa biết tiền tố → camp của page đó rơi vào "Chưa rõ page".
// ════════════════════════════════════════════════════════════════════════════

export const PAGE_KIDS = "Hương Chất Kids";
export const PAGE_MOMMY = "Mommy And Baby";
export const PAGE_KBHC = "Kids by HC";
export const PAGE_WEB = "Website";

export const LOC_PAGE = [
  { khoa: "kids", page: PAGE_KIDS, nhan: "Kids" },
  { khoa: "mommy", page: PAGE_MOMMY, nhan: "Mommy" },
  { khoa: "kbhc", page: PAGE_KBHC, nhan: "Kids by HC" },
  { khoa: "web", page: PAGE_WEB, nhan: "Website" },
  { khoa: "gop_cu", page: PAGE_GOP_CU, nhan: "Kids + Mommy (cũ, chưa tách)" },
] as const;
export type KhoaLocPage = (typeof LOC_PAGE)[number]["khoa"];
export const docLocPage = (v: unknown) => LOC_PAGE.find((x) => x.khoa === v) ?? null;

/** Tên hiện cho giá trị page lưu trong sổ. */
export const nhanPage = (p: string | null) => (p === PAGE_GOP_CU ? "Kids + Mommy (cũ)" : (p ?? "Chung"));

/** Page của một khoản chi (null = Chung / chưa chọn page). */
export function pageCuaDong(r: { loai: string; nguonPage: string | null }): string | null {
  return r.nguonPage ?? (r.loai === "ads_web" ? PAGE_WEB : null);
}

/** Từ khoá tên campaign → page. KBHC xét trước (tên camp có thể chứa cả hai chuỗi). */
export const TU_KHOA_PAGE_META: [string, string][] = [
  ["KBHC", PAGE_KBHC],
  ["HCMAB", PAGE_MOMMY],
];

const boDauHoa = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toUpperCase();

export function pageCuaCampaign(ten: string): string | null {
  const t = boDauHoa(ten);
  return TU_KHOA_PAGE_META.find(([k]) => t.includes(k))?.[1] ?? null;
}

/** Cộng chi tiêu từng campaign theo page; camp không rõ page gom ở khoá "". */
export function chiMetaTheoPage(camps: { campaignName: string; spend: number }[]): Record<string, number> {
  const ra: Record<string, number> = {};
  for (const c of camps) {
    const p = pageCuaCampaign(c.campaignName) ?? "";
    ra[p] = (ra[p] ?? 0) + c.spend;
  }
  for (const k of Object.keys(ra)) ra[k] = Math.round(ra[k]);
  return ra;
}

export function tongTheoLoai(rows: { loai: string; soTien: number }[]): Partial<Record<LoaiChiPhi, number>> {
  const ra: Partial<Record<LoaiChiPhi, number>> = {};
  for (const r of rows) if (LOAI_CHI_PHI.some((l) => l.loai === r.loai)) ra[r.loai as LoaiChiPhi] = (ra[r.loai as LoaiChiPhi] ?? 0) + r.soTien;
  return ra;
}

/** Cột của bảng chéo: 4 page + "Kids + Mommy (cũ)" (chỉ khi sổ còn khoản chưa tách) + Chung. */
export function cotPage(rows: { loai: string; nguonPage: string | null }[]): (string | null)[] {
  const coCu = rows.some((r) => r.nguonPage === PAGE_GOP_CU);
  return [PAGE_KIDS, PAGE_MOMMY, PAGE_KBHC, PAGE_WEB, ...(coCu ? [PAGE_GOP_CU] : []), null];
}

/** Bảng chéo loại × page của sổ nhập tay: mỗi loại có chi → một dòng {loai, theoPage[cot], tong}. */
export function bangLoaiPage(rows: { loai: string; soTien: number; nguonPage: string | null }[]) {
  const cot = cotPage(rows);
  const dong = LOAI_CHI_PHI.map((l) => {
    const cua = rows.filter((r) => r.loai === l.loai);
    const theoPage = cot.map((p) => cua.filter((r) => pageCuaDong(r) === p).reduce((t, r) => t + r.soTien, 0));
    return { loai: l.loai, nhan: l.nhan, nhom: l.nhom, theoPage, tong: theoPage.reduce((a, b) => a + b, 0) };
  }).filter((d) => d.tong > 0);
  return { cot, dong };
}
