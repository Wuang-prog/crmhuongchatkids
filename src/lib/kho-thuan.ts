/**
 * KHO — phần THUẦN (19/10/2026 — chủ: "thêm cho tôi tab Kho trong CRM tương tự với kho trên
 * Nhanh"). Test: kho-thuan.test.ts. Phần đọc DB / gọi Nhanh ở lib/kho.ts.
 */

/** Số tồn MỘT kho như màn "Tồn kho" của Nhanh (product/list → inventory.depots[]). */
export type TonKho = {
  /** Tồn thực trong kho. */
  ton: number;
  /** Đang giao (đơn đã xuất, chưa giao xong). */
  dangGiao: number;
  /** Tạm giữ cho đơn chưa xuất. */
  tamGiu: number;
  /** Hàng lỗi. */
  loi: number;
  /** Đang chuyển kho. */
  dangChuyen: number;
  /** Có thể bán. */
  coTheBan: number;
};

type DepotRaw = {
  id?: number;
  remain?: number;
  shipping?: number;
  holding?: number;
  damaged?: number;
  transfering?: number;
  available?: number;
};

const so = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/**
 * Đọc tồn của kho `depotId` từ `raw` sản phẩm Nhanh. Lấy ở CẤP KHO, không lấy cấp tổng: số
 * `available` tổng của Nhanh có lúc âm sâu (vd -3233 trong khi kho còn 512 có thể bán).
 * Không có dòng kho đó → dùng số tổng (cửa hàng một kho).
 */
export function docTonKho(raw: unknown, depotId: number | null): TonKho {
  const inv = (raw as { inventory?: DepotRaw & { depots?: DepotRaw[] } } | null)?.inventory;
  const d = (depotId ? inv?.depots?.find((x) => x.id === depotId) : undefined) ?? inv ?? {};
  return {
    ton: so(d.remain),
    dangGiao: so(d.shipping),
    tamGiu: so(d.holding),
    loi: so(d.damaged),
    dangChuyen: so(d.transfering),
    coTheBan: so(d.available),
  };
}

/** Giá vốn bình quân (prices.avgCost), rơi về giá nhập. */
export function docGiaVon(raw: unknown): number {
  const p = (raw as { prices?: { avgCost?: number; import?: number } } | null)?.prices;
  return so(p?.avgCost) || so(p?.import);
}

export type MucTon = "het" | "sap_het" | "con" | "am";

/** Xếp mức tồn theo SỐ CÓ THỂ BÁN (cái sale cần biết khi lên đơn). */
export function mucTon(t: Pick<TonKho, "ton" | "coTheBan">, nguongSapHet = 10): MucTon {
  if (t.coTheBan < 0 || t.ton < 0) return "am";
  if (t.coTheBan === 0) return "het";
  if (t.coTheBan < nguongSapHet) return "sap_het";
  return "con";
}

/** Còn đủ bán bao nhiêu ngày theo tốc độ bán `ban` trong `soNgay` ngày. null = chưa bán. */
export function soNgayDuBan(coTheBan: number, ban: number, soNgay = 30): number | null {
  if (ban <= 0) return null;
  return Math.max(0, Math.floor(coTheBan / (ban / soNgay)));
}

/** Kiểu phiếu (mode) theo tài liệu bill/list v3 Nhanh. */
const KIEU_PHIEU: Record<number, string> = {
  1: "Giao hàng",
  2: "Bán lẻ",
  3: "Chuyển kho",
  5: "Nhà cung cấp",
  6: "Bán sỉ",
};

/**
 * Nhãn phiếu: "Nhập · Nhà cung cấp", "Xuất · Chuyển kho"… (type 1 = nhập, 2 = xuất). Phiếu NHẬP kiểu
 * bán (giao hàng / bán lẻ / bán sỉ) là hàng khách TRẢ VỀ (đơn đổi, thu hồi — đo 19/10/2026).
 */
export function nhanPhieu(type: number, mode: number): string {
  if (type === 1 && (mode === 1 || mode === 2 || mode === 6)) return `Nhập hàng trả · ${KIEU_PHIEU[mode]}`;
  return `${type === 1 ? "Nhập" : type === 2 ? "Xuất" : "Phiếu"} · ${KIEU_PHIEU[mode] ?? `kiểu ${mode}`}`;
}
