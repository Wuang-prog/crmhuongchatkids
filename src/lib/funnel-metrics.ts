/**
 * TỈ LỆ ĐIỀN FORM (landing conversion rate) — HÀM THUẦN (không DB, không mạng) cho
 * `/reports/funnel`. Một nguồn sự thật: đổi ngưỡng ở ĐÂY là đổi cả trang báo cáo.
 *
 * VÌ SAO ĐO: chi phí mỗi lead tách được thành 2 vế
 *
 *      CPL = (chi phí mỗi lượt xem)  ÷  (tỉ lệ điền form)
 *
 * Trước đây hệ chỉ đo vế trái (CPL từ `/ads`) và tỉ lệ bấm (Meta) nên CPL cao là mù:
 * không biết do quảng cáo đắt (CPV cao) hay do trang đích kém (tỉ lệ điền form thấp).
 * Có `page_views` làm mẫu số thì đọc được thẳng: CPV tăng ⇒ vấn đề ở QUẢNG CÁO;
 * tỉ lệ điền form giảm ⇒ vấn đề ở TRANG ĐÍCH.
 *
 * Công thức CPL/CPA/tỉ lệ chốt/ROAS KHÔNG viết lại ở đây — gọi thẳng `tinhChiSoAds`
 * của `ads-metrics.ts` để `/ads` và `/reports/funnel` không bao giờ lệch nhau.
 */

import { gopCrmTheoKhoa, tinhChiSoAds, type ChiSoAds } from "./ads-metrics";

/**
 * Dưới ngưỡng LƯỢT XEM này thì tỉ lệ điền form là nhiễu — 30 lượt xem mà 3 lead ra 10%,
 * thêm/bớt 1 lead đã nhảy ±3,3 điểm %. Dòng như vậy phải làm mờ + hiện "mẫu nhỏ (n=X)"
 * thay cho %, giống quy ước `MAU_NHO_TOI_THIEU` của `/ads` (chỉ khác: ở đó đếm LEAD,
 * ở đây đếm LƯỢT XEM vì lượt xem mới là mẫu số của tỉ lệ này).
 */
export const MAU_NHO_LUOT_XEM = 30;

/** Mẫu quá nhỏ để đọc tỉ lệ điền form (nhiễu thống kê). */
export function laMauNhoLuotXem(luotXem: number | null | undefined): boolean {
  return (Number(luotXem) || 0) < MAU_NHO_LUOT_XEM;
}

/**
 * Tỉ lệ điền form = lead ÷ lượt xem. TỈ LỆ 0..1 (nhân 100 khi hiển thị) — cùng quy ước
 * với `tiLeChot` của `ads-metrics.ts`.
 *
 * - 0 lượt xem → `null` (KHÔNG Infinity/NaN): "—" trung thực hơn một con số vô nghĩa.
 * - Có lượt xem mà 0 lead → `0` (0% là thông tin THẬT, khác hẳn "chưa đo được").
 * - KHÔNG kẹp trần 100%: lead > lượt xem là dấu hiệu ĐANG ĐẾM HỤT lượt xem (khách chặn
 *   JS, tắt cookie, hoặc quay lại điền form ở ngày khác nên lượt xem rơi vào ngày trước).
 *   Kẹp về 100% là giấu lỗi đo — để số thật hiện ra thì mới biết mà sửa.
 */
export function tinhTiLeDienForm(
  luotXem: number | string | null | undefined,
  leads: number | string | null | undefined,
): number | null {
  const v = Number(luotXem) || 0;
  const l = Number(leads) || 0;
  if (v <= 0) return null;
  return l / v;
}

export type ChiSoFunnel = ChiSoAds & {
  /** Tỉ lệ điền form 0..1 — null khi chưa có lượt xem nào. */
  tiLeDienForm: number | null;
  /** Chi phí mỗi LƯỢT XEM (vế còn lại của CPL). null khi chưa tiêu / chưa có lượt xem. */
  cpv: number | null;
};

/**
 * Bộ chỉ số 1 dòng báo cáo phễu: CPL/CPA/tỉ lệ chốt/ROAS (lấy nguyên của `/ads`) + 2 số
 * MỚI tách CPL ra làm 2 vế: `cpv` và `tiLeDienForm`. Mọi mẫu số = 0 đều ra `null`.
 *
 * Quan hệ bắc cầu (đúng tới sai số làm tròn): `cpl === cpv / tiLeDienForm`.
 */
export function tinhChiSoFunnel(d: {
  spend: number | string | null | undefined;
  views: number | string | null | undefined;
  crmLeads: number | string | null | undefined;
  crmClosed: number | string | null | undefined;
  crmRevenue: number | string | null | undefined;
}): ChiSoFunnel {
  const spend = Number(d.spend) || 0;
  const views = Number(d.views) || 0;
  return {
    ...tinhChiSoAds(d),
    tiLeDienForm: tinhTiLeDienForm(views, d.crmLeads),
    cpv: views > 0 && spend > 0 ? spend / views : null,
  };
}

export type GopFunnel = {
  views: number;
  crmLeads: number;
  crmClosed: number;
  crmRevenue: number;
};

export type FunnelDongTho = {
  khoa: string | null | undefined;
  views?: number | string | null;
  leads?: number | string | null;
  closed?: number | string | null;
  revenue?: number | string | null;
};

/**
 * Gộp các dòng đã group ở SQL về map theo khóa (campaign_id / ad_id / slug / project).
 * Nhét CHUNG dòng "đếm lượt xem" (bảng `page_views`) và dòng "đếm lead/chốt/doanh thu"
 * (bảng `leads`) vào một mảng là ra đủ 4 số của 1 dòng báo cáo.
 *
 * Phần lead/chốt/doanh thu ỦY QUYỀN cho `gopCrmTheoKhoa` của `ads-metrics.ts` (đừng chép
 * lại cách gộp — `/ads` và `/reports/funnel` phải cộng y hệt nhau); ở đây chỉ cộng thêm
 * cột `views` và giữ đúng quy ước khóa rỗng → `khoaTrong` (không cắt dữ liệu im lặng).
 * Driver Postgres trả bigint dưới dạng CHUỖI → ép Number tại đây.
 */
export function gopFunnelTheoKhoa(
  rows: readonly FunnelDongTho[],
  khoaTrong: string,
): Map<string, GopFunnel> {
  const crm = gopCrmTheoKhoa(rows, khoaTrong);
  const out = new Map<string, GopFunnel>();
  for (const [k, v] of crm) out.set(k, { views: 0, ...v });
  for (const r of rows) {
    const k = r.khoa == null || r.khoa === "" ? khoaTrong : r.khoa;
    const cur = out.get(k) ?? {
      views: 0,
      crmLeads: 0,
      crmClosed: 0,
      crmRevenue: 0,
    };
    cur.views += Number(r.views ?? 0) || 0;
    out.set(k, cur);
  }
  return out;
}
