/**
 * KHÁCH MỚI / KHÁCH QUAY LẠI — phần THUẦN (03/12/2026 — chủ: "trong báo cáo tổng thể anh muốn
 * có bảng dữ liệu doanh thu khách hàng mới, khách hàng tái mua lại, tần suất tái mua, tỉ lệ
 * doanh thu khách cũ / khách mới"). Truy vấn ở lib/khach-moi-cu.ts.
 *
 * Một khách = SĐT (chỉ chữ số) trong job. Khách MỚI = chưa có đơn nào (không huỷ/hoàn) lên
 * TRƯỚC kỳ; khách QUAY LẠI (cũ) = đã có. Doanh thu = tiền hàng đơn lên trong kỳ trừ huỷ/hoàn —
 * cùng luật với Dashboard nên Mới + Cũ + Không rõ SĐT = Doanh thu của báo cáo.
 */

export type NhomKhach = { soKhach: number; soDon: number; doanhThu: number };

export type KhachMoiCuKy = {
  moi: NhomKhach;
  cu: NhomKhach;
  /** Đơn không gắn được SĐT (khách sỉ / đơn thiếu số) — để tổng khớp doanh thu. */
  khongRo: NhomKhach;
  /** Khách mới mua ≥ 2 đơn ngay trong kỳ. */
  moiMuaLaiTrongKy: number;
  /** Khách cũ: khoảng cách (ngày) từ đơn gần nhất trước kỳ tới đơn đầu trong kỳ. */
  chuKyTrungVi: number | null;
  chuKyTrungBinh: number | null;
  /** Khách cũ theo LẦN MUA tính tới hết kỳ (đơn trước kỳ + đơn trong kỳ). */
  phanBoLanMua: { lan2: number; lan3: number; lan4_5: number; lan6: number };
};

export const NHOM_RONG: NhomKhach = { soKhach: 0, soDon: 0, doanhThu: 0 };

export function tongNhom(...ds: NhomKhach[]): NhomKhach {
  return ds.reduce((t, x) => ({ soKhach: t.soKhach + x.soKhach, soDon: t.soDon + x.soDon, doanhThu: t.doanhThu + x.doanhThu }), NHOM_RONG);
}

/** Đơn TB / khách (1 chữ số thập phân); null khi không có khách. */
export function donMoiKhach(n: NhomKhach): number | null {
  return n.soKhach ? Math.round((n.soDon / n.soKhach) * 10) / 10 : null;
}

export function doanhThuMoiKhach(n: NhomKhach): number | null {
  return n.soKhach ? Math.round(n.doanhThu / n.soKhach) : null;
}

/**
 * "Khách cũ : khách mới = 1,8 : 1" — tỉ lệ doanh thu khách cũ trên khách mới.
 * null khi khách mới không có doanh thu (chia 0).
 */
export function tiLeCuTrenMoi(k: Pick<KhachMoiCuKy, "moi" | "cu">): number | null {
  if (k.moi.doanhThu <= 0) return null;
  return Math.round((k.cu.doanhThu / k.moi.doanhThu) * 100) / 100;
}

export function chuoiTiLeCuMoi(k: Pick<KhachMoiCuKy, "moi" | "cu">): string {
  const r = tiLeCuTrenMoi(k);
  if (r == null) return k.cu.doanhThu > 0 ? "chỉ có khách cũ" : "—";
  return `${r.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} : 1`;
}
