import { docThanhToan } from "@/lib/tai-khoan-nhan";
/**
 * Dựng dữ liệu điền sẵn cho hộp thoại SỬA ĐƠN từ request v3 đã gửi Nhanh lúc tạo
 * (`shipping_orders.raw_request`, khuôn buildNhanhV3Payload). Thuần — không đụng DB.
 *
 * `discount` trong products là TIỀN CK CẢ DÒNG (chiều gửi) → điền vào ô "CK dòng (₫)".
 * CK % cả đơn không tái tạo được từ request (đã quy ra tiền từng dòng) → lấy từ
 * `shipping_orders.discount_percent` nếu có; khi đó bỏ CK tiền dòng để không tính đôi.
 */
export type BatDauSuaDon = {
  name: string;
  mobile: string;
  address: string;
  cityId: string;
  districtId: string;
  wardId: string;
  lines: { productId: string; qty: string; price: string; ckTien: string }[];
  shipFee: string;
  deposit: string;
  /** 02/10/2026 — "ck" chuyển khoản / "coc" đặt cọc + tài khoản nhận (id Nhanh, "" = chưa có). */
  hinhThucTraTruoc: "ck" | "coc";
  /** Đơn gửi bằng địa chỉ 2 cấp (v2) hay 3 cấp (v1). */
  locationVersion: "v1" | "v2";
  taiKhoanNhanId: string;
  ckPct: string;
  carrierId: string;
  serviceId: string;
  customerNote: string;
};

export function batDauSuaDonTuRequest(
  raw: unknown,
  discountPercent: number | null | undefined,
): BatDauSuaDon | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const info = (r.info ?? {}) as Record<string, unknown>;
  const addr = (r.shippingAddress ?? {}) as Record<string, unknown>;
  const carrier = (r.carrier ?? {}) as Record<string, unknown>;
  const pay = (r.payment ?? {}) as Record<string, unknown>;
  const sp = Array.isArray(r.products)
    ? (r.products as Record<string, unknown>[])
    : [];
  const s = (v: unknown) => (v == null || v === 0 || v === "" ? "" : String(v));
  const coPct = Boolean(discountPercent && discountPercent > 0);
  return {
    name: String(addr.name ?? ""),
    mobile: String(addr.mobile ?? ""),
    address: String(addr.address ?? ""),
    cityId: s(addr.cityId),
    districtId: s(addr.districtId),
    wardId: s(addr.wardId),
    locationVersion: addr.locationVersion === "v2" ? "v2" : "v1",
    lines: sp
      .filter((p) => Number(p.id ?? 0) > 0)
      .map((p) => ({
        productId: String(p.id),
        qty: String(p.quantity ?? 1),
        price: String(p.price ?? 0),
        ckTien: coPct ? "" : s(p.discount),
      })),
    shipFee: s(carrier.customerShipFee ?? r.customerShipFee),
    deposit: s(docThanhToan(pay).soTien),
    hinhThucTraTruoc: docThanhToan(pay).hinhThuc,
    taiKhoanNhanId: s(docThanhToan(pay).taiKhoanId),
    ckPct: coPct ? String(discountPercent) : "",
    carrierId: s(carrier.id),
    serviceId: s(carrier.serviceId),
    customerNote: String(info.description ?? ""),
  };
}
