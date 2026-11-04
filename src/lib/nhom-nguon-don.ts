import type { DongNguon } from "@/lib/doanh-thu-nguon";

// ════════════════════════════════════════════════════════════════════════════
// GOM NGUỒN ĐƠN THEO ĐỘI (04/11/2026 — chủ: "tách nguồn đơn từ website, Resale và CSKH, Sale Page, Shopee.
// Từng nguồn cụ thể doanh số bao nhiêu, tổng doanh số từ các nguồn"). Hàm thuần, test ở nhom-nguon-don.test.ts.
//   · Web → Website  · TLsale → Resale (kiểm 10/2026: 194/207 đơn TLsale do vai trò resale lên)
//   · CSKH, CSKH FB → CSKH  · "<trang> ads|mess mới|cũ" (lib/nguon-page.ts) → Sale Page
//   · Shopee = bảng đơn sàn riêng (cộng thêm nguồn Nhanh tên Shopee nếu có)
//   · Còn lại → Khác, ghi rõ gồm nguồn nào: tổng các dòng luôn khớp tổng doanh số, không rơi đơn nào.
// ════════════════════════════════════════════════════════════════════════════

export type NhomNguon = "web" | "resale" | "cskh" | "sale_page" | "shopee" | "khac";

export const TEN_NHOM: Record<NhomNguon, string> = {
  web: "Website",
  resale: "Resale",
  cskh: "CSKH",
  sale_page: "Sale Page",
  shopee: "Shopee",
  khac: "Khác",
};

const THU_TU: NhomNguon[] = ["web", "resale", "cskh", "sale_page", "shopee", "khac"];

const bo = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/\s+/g, " ").trim();

export function nhomCuaNguon(ten: string): NhomNguon {
  const t = bo(ten);
  if (/^web(site)?\b/.test(t)) return "web";
  if (/^(tl ?sale|telesale|resale)\b/.test(t)) return "resale";
  if (/^cskh\b/.test(t)) return "cskh";
  if (/\b(ads|mess) (moi|cu)$/.test(t)) return "sale_page";
  if (/\bshopee\b/.test(t)) return "shopee";
  return "khac";
}

export type DongNhom = {
  nhom: NhomNguon;
  ten: string;
  soDon: number;
  doanhThu: number;
  doanhThuTruoc: number;
  /** Tên nguồn Nhanh gom vào dòng này (có đơn trong kỳ). */
  gom: string[];
};

/**
 * Luôn có 4 nhóm chính; Shopee khi job có bán sàn hoặc có đơn; Khác chỉ khi có số.
 * `san` = doanh thu đơn sàn (null: job không bán sàn).
 */
export function gomNhomNguon(
  ds: Pick<DongNguon, "nguon" | "soDon" | "doanhThu" | "doanhThuTruoc">[],
  san: { soDon: number; doanhThu: number; doanhThuTruoc: number } | null,
): { dong: DongNhom[]; tong: number; tongTruoc: number; tongDon: number } {
  const m = new Map<NhomNguon, DongNhom>(
    THU_TU.map((nhom) => [nhom, { nhom, ten: TEN_NHOM[nhom], soDon: 0, doanhThu: 0, doanhThuTruoc: 0, gom: [] }]),
  );
  for (const x of ds) {
    const d = m.get(nhomCuaNguon(x.nguon))!;
    d.soDon += x.soDon;
    d.doanhThu += x.doanhThu;
    d.doanhThuTruoc += x.doanhThuTruoc;
    if (x.soDon > 0) d.gom.push(x.nguon);
  }
  if (san) {
    const d = m.get("shopee")!;
    d.soDon += san.soDon;
    d.doanhThu += san.doanhThu;
    d.doanhThuTruoc += san.doanhThuTruoc;
  }
  const dong = THU_TU.map((n) => m.get(n)!).filter((d) => {
    if (d.nhom === "shopee") return san != null || d.soDon > 0 || d.doanhThuTruoc > 0;
    if (d.nhom === "khac") return d.soDon > 0 || d.doanhThuTruoc > 0;
    return true;
  });
  return {
    dong,
    tong: dong.reduce((t, d) => t + d.doanhThu, 0),
    tongTruoc: dong.reduce((t, d) => t + d.doanhThuTruoc, 0),
    tongDon: dong.reduce((t, d) => t + d.soDon, 0),
  };
}
