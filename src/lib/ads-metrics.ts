// Chỉ số & ngưỡng đánh giá quảng cáo — HÀM THUẦN (không DB, không mạng), dùng CHUNG
// cho API `/api/ads` và UI `/ads`. Một nguồn sự thật: đổi ngưỡng ở ĐÂY là đổi cả 2 nơi.
//
// Lý do tồn tại: cấp campaign trộn chung nhiều ad có hiệu quả chênh nhau hàng chục lần
// (số thật prod: cùng job KBHC — 1 ad 45 lead/18 chốt = 40%, 1 ad khác 15 lead/2 chốt
// = 13%). Muốn cắt/scale phải đọc ở CẤP AD, và 2 cột quyết định là TỈ LỆ CHỐT + CPA.

/**
 * Ngưỡng CPL "tốt" — chủ đặt mục tiêu 200–300k. CPL ≤ mức này = XANH (scale được).
 * ĐỔI Ở ĐÂY (một chỗ duy nhất) khi mục tiêu thay đổi.
 */
export const CPL_MUC_TIEU = 300_000;

/** CPL > mức này = ĐỎ (cân nhắc cắt). Giữa CPL_MUC_TIEU và mức này = VÀNG (theo dõi). */
export const CPL_NGUONG_DO = 600_000;

/**
 * Dưới ngưỡng lead này thì mọi tỉ lệ đều là NHIỄU — 1 lead chốt/không chốt đã đổi
 * tỉ lệ hàng chục %. Dòng như vậy phải làm mờ + gắn nhãn "mẫu nhỏ", KHÔNG cắt/scale.
 */
export const MAU_NHO_TOI_THIEU = 10;

export type MucCpl = "xanh" | "vang" | "do";

/** Xếp mức CPL theo ngưỡng. null khi chưa đủ dữ liệu (chưa tiêu hoặc chưa có lead). */
export function mucCpl(cpl: number | null | undefined): MucCpl | null {
  if (cpl === null || cpl === undefined || !Number.isFinite(cpl)) return null;
  if (cpl <= CPL_MUC_TIEU) return "xanh";
  if (cpl <= CPL_NGUONG_DO) return "vang";
  return "do";
}

/** Mẫu quá nhỏ để ra quyết định (nhiễu thống kê). */
export function laMauNho(crmLeads: number | null | undefined): boolean {
  return (Number(crmLeads) || 0) < MAU_NHO_TOI_THIEU;
}

export type ChiSoAds = {
  /** Chi tiêu / lead CRM thật. */
  cpl: number | null;
  /** Chi tiêu / đơn chốt CRM thật. */
  cpa: number | null;
  /** Đơn chốt / lead CRM — TỈ LỆ 0..1 (nhân 100 khi hiển thị). */
  tiLeChot: number | null;
  /** Doanh thu / chi tiêu. */
  roas: number | null;
};

/**
 * CPL/CPA/tỉ lệ chốt/ROAS từ số CRM THẬT. Mọi mẫu số = 0 đều trả `null` (KHÔNG trả
 * Infinity/NaN) — "—" trên UI trung thực hơn một con số vô nghĩa.
 * Công thức giữ nguyên như bảng campaign đang chạy để 3 cấp đọc nhất quán.
 */
export function tinhChiSoAds(d: {
  spend: number | string | null | undefined;
  crmLeads: number | string | null | undefined;
  crmClosed: number | string | null | undefined;
  crmRevenue: number | string | null | undefined;
}): ChiSoAds {
  const spend = Number(d.spend) || 0;
  const leads = Number(d.crmLeads) || 0;
  const closed = Number(d.crmClosed) || 0;
  const revenue = Number(d.crmRevenue) || 0;
  return {
    cpl: leads > 0 && spend > 0 ? spend / leads : null,
    cpa: closed > 0 && spend > 0 ? spend / closed : null,
    tiLeChot: leads > 0 ? closed / leads : null,
    roas: spend > 0 && revenue > 0 ? revenue / spend : null,
  };
}

export type CrmGop = { crmLeads: number; crmClosed: number; crmRevenue: number };

export type CrmDongTho = {
  khoa: string | null | undefined;
  leads?: number | string | null;
  closed?: number | string | null;
  revenue?: number | string | null;
};

/**
 * Gộp các dòng CRM đã group ở SQL về map theo khóa (ad_id / adset_id / campaign_id).
 * - Cộng dồn khi trùng khóa → nhét CHUNG dòng "đếm lead" và dòng "đếm chốt/doanh thu"
 *   vào một mảng là ra đủ 3 số.
 * - Khóa null/rỗng (lead không gắn ad_id) gom vào `khoaTrong` thay vì biến mất —
 *   không cắt dữ liệu im lặng.
 * - Driver Neon trả bigint dưới dạng CHUỖI → ép Number ở đây, đừng để lọt ra ngoài.
 */
export function gopCrmTheoKhoa(
  rows: readonly CrmDongTho[],
  khoaTrong: string,
): Map<string, CrmGop> {
  const out = new Map<string, CrmGop>();
  for (const r of rows) {
    const k = r.khoa == null || r.khoa === "" ? khoaTrong : r.khoa;
    const cur = out.get(k) ?? { crmLeads: 0, crmClosed: 0, crmRevenue: 0 };
    cur.crmLeads += Number(r.leads ?? 0) || 0;
    cur.crmClosed += Number(r.closed ?? 0) || 0;
    cur.crmRevenue += Number(r.revenue ?? 0) || 0;
    out.set(k, cur);
  }
  return out;
}

/**
 * Sắp CPL TĂNG DẦN (rẻ nhất lên đầu — thứ tự chủ shop cần để scale). Dòng chưa có CPL
 * (chưa tiêu / chưa có lead) xuống cuối; đồng CPL thì chi tiêu nhiều hơn lên trước.
 */
export function sapXepTheoCpl<T extends { cpl: number | null; spend: number }>(
  rows: readonly T[],
): T[] {
  return [...rows].sort((a, b) => {
    if (a.cpl == null && b.cpl == null) return b.spend - a.spend;
    if (a.cpl == null) return 1;
    if (b.cpl == null) return -1;
    return a.cpl - b.cpl || b.spend - a.spend;
  });
}
