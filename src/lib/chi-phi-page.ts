import { LOAI_CHI_PHI, type LoaiChiPhi } from "@/lib/tai-chinh";

// ════════════════════════════════════════════════════════════════════════════
// CHI PHÍ THEO PAGE — phần THUẦN (12/11/2026, test ở chi-phi-page.test.ts). Chủ: "tách chi phí quảng cáo Meta Kids và Mommy riêng
// biệt · tải file Excel · lọc chi phí theo từng page (Kids, Mommy, Website)".
//   · Khoản nhập tay: page = cột nguon_page; "Quảng cáo Web" chưa chọn page tính là Website.
//   · Meta tự lấy: page theo TIỀN TỐ TÊN campaign (quy ước "<VIẾT TẮT PAGE> - …", skill them-job-moi): KBHC = Kids by HC,
//     HCMAB = Kids - Mommy. Camp không khớp → "Chưa rõ page".
// ════════════════════════════════════════════════════════════════════════════

export const PAGE_KIDS = "Kids by HC";
export const PAGE_MOMMY = "Kids - Mommy";
export const PAGE_WEB = "Website";

export const LOC_PAGE = [
  { khoa: "kids", page: PAGE_KIDS, nhan: "Kids" },
  { khoa: "mommy", page: PAGE_MOMMY, nhan: "Mommy" },
  { khoa: "web", page: PAGE_WEB, nhan: "Website" },
] as const;
export type KhoaLocPage = (typeof LOC_PAGE)[number]["khoa"];
export const docLocPage = (v: unknown) => LOC_PAGE.find((x) => x.khoa === v) ?? null;

/** Page của một khoản chi (null = Chung / chưa chọn page). */
export function pageCuaDong(r: { loai: string; nguonPage: string | null }): string | null {
  return r.nguonPage ?? (r.loai === "ads_web" ? PAGE_WEB : null);
}

/** Từ khoá tên campaign → page. KBHC xét trước (tên camp có thể chứa cả hai chuỗi). */
export const TU_KHOA_PAGE_META: [string, string][] = [
  ["KBHC", PAGE_KIDS],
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

/** Cột của bảng chéo: 3 page + Chung. */
export const COT_PAGE: (string | null)[] = [PAGE_KIDS, PAGE_MOMMY, PAGE_WEB, null];

/** Bảng chéo loại × page của sổ nhập tay: mỗi loại có chi → một dòng {loai, theoPage[4], tong}. */
export function bangLoaiPage(rows: { loai: string; soTien: number; nguonPage: string | null }[]) {
  return LOAI_CHI_PHI.map((l) => {
    const cua = rows.filter((r) => r.loai === l.loai);
    const theoPage = COT_PAGE.map((p) => cua.filter((r) => pageCuaDong(r) === p).reduce((t, r) => t + r.soTien, 0));
    return { loai: l.loai, nhan: l.nhan, nhom: l.nhom, theoPage, tong: theoPage.reduce((a, b) => a + b, 0) };
  }).filter((d) => d.tong > 0);
}
