/**
 * TÁCH ĐƠN SÀN TỪ DÒNG ĐƠN NHANH v3 — phần THUẦN (test ở don-san-tach.test.ts). Xem lib/don-san.ts.
 *
 * Mẫu thật 05/10/2026 (HCMAB): `channel.saleChannel` 42 = Shopee, `channel.appOrderId` = mã
 * đơn Shopee, `channel.shopId`; dòng SP `products[].totalAmount` (= giá × SL − CK);
 * `carrier.ecomFee` = phí sàn; `payment.businessPayment` = shop thực nhận; không có SĐT.
 */

/** saleChannel Nhanh → sàn. Chỉ mã đã đối chiếu dữ liệu thật. */
export const SAN_THEO_KENH: Record<number, { san: string; ten: string }> = {
  42: { san: "shopee", ten: "Shopee" },
};

export type DonSanDong = {
  id: string;
  san: string;
  kenh: number;
  shopId: string | null;
  maSan: string | null;
  trangThai: string;
  trangThaiNhanh: number | null;
  tienHang: number;
  phiSan: number;
  thucNhan: number;
  soLuong: number;
  sanPham: { id: string | null; ma: string | null; ten: string; sl: number; tien: number }[];
  taoLuc: Date;
  raw: unknown;
};

const so = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const chuoi = (v: unknown) => (v == null || String(v).trim() === "" || String(v) === "0" ? null : String(v).trim());

/** null = không phải đơn sàn (hoặc thiếu mã đơn / ngày tạo). */
export function tachDonSan(raw: unknown, trangThai: string): DonSanDong | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const info = (r.info ?? {}) as Record<string, unknown>;
  const ch = (r.channel ?? {}) as Record<string, unknown>;
  const kenh = so(ch.saleChannel);
  const san = SAN_THEO_KENH[kenh];
  if (!san) return null;
  const id = chuoi(info.id);
  const ts = so(info.createdAt);
  if (!id || !ts) return null;
  const ds = Array.isArray(r.products) ? (r.products as Record<string, unknown>[]) : [];
  const sanPham = ds.map((p) => ({
    id: chuoi(p.id ?? p.productId),
    ma: chuoi(p.code),
    ten: String(p.name ?? p.productName ?? "").trim() || "(không tên)",
    sl: so(p.quantity),
    tien: p.totalAmount != null ? so(p.totalAmount) : so(p.price) * so(p.quantity) - so(p.discount),
  }));
  const carrier = (r.carrier ?? {}) as Record<string, unknown>;
  const pay = (r.payment ?? {}) as Record<string, unknown>;
  const ma = so(info.status);
  return {
    id,
    san: san.san,
    kenh,
    shopId: chuoi(ch.shopId),
    maSan: chuoi(ch.appOrderId),
    trangThai,
    trangThaiNhanh: ma || null,
    tienHang: sanPham.reduce((t, x) => t + x.tien, 0),
    phiSan: so(carrier.ecomFee),
    thucNhan: so(pay.businessPayment),
    soLuong: sanPham.reduce((t, x) => t + x.sl, 0),
    sanPham,
    taoLuc: new Date(ts * 1000),
    // Bỏ địa chỉ / tên người nhận khỏi bản lưu — báo cáo doanh thu không cần.
    raw: { info, channel: ch, carrier, payment: pay },
  };
}
