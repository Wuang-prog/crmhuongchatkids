import { docThanhToan } from "@/lib/tai-khoan-nhan";
import { laMoTaUpsale } from "@/lib/upsale-thuan";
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
  /** `upsale` (16/11/2026): dòng CRM đã ghi chú "Upsale" lúc gửi (products[].description) — giữ đánh dấu khi sửa. */
  lines: { productId: string; qty: string; price: string; ckTien: string; upsale?: boolean }[];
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
  /** 02/10/2026 — bản Nhanh đang ghi (`raw_response`). Có dòng SP → điền theo Nhanh: kho/sale
   *  đã sửa giá, thêm SP trên Nhanh thì mở sửa trong CRM không được kéo đơn về bản cũ. */
  rawResponse?: unknown,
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
  const spNhanh =
    rawResponse && typeof rawResponse === "object" && Array.isArray((rawResponse as Record<string, unknown>).products)
      ? ((rawResponse as Record<string, unknown>).products as Record<string, unknown>[])
      : [];
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  // Dòng upsale: ghi chú dòng trên Nhanh (nếu Nhanh trả) hoặc bản CRM đã gửi, khớp theo mã SP.
  const maUpsale = new Set(
    [...spNhanh, ...(sp as Record<string, unknown>[])]
      .filter((p) => laMoTaUpsale(p.description))
      .map((p) => String(p.id ?? p.productId)),
  );
  const linesGoc =
    spNhanh.length > 0
      ? spNhanh
          .filter((p) => n(p.id ?? p.productId) > 0)
          .map((p) => {
            const sl = n(p.quantity) || 1;
            const gia = n(p.price);
            // CK cả dòng = nguyên giá × SL − thành tiền Nhanh tính (đã gồm CK).
            const ck = "totalAmount" in p ? Math.max(0, Math.round(gia * sl - n(p.totalAmount))) : n(p.discount);
            return { productId: String(p.id ?? p.productId), qty: String(sl), price: String(gia), ckTien: coPct ? "" : s(ck) };
          })
      : sp
          .filter((p) => Number(p.id ?? 0) > 0)
          .map((p) => ({
            productId: String(p.id),
            qty: String(p.quantity ?? 1),
            price: String(p.price ?? 0),
            ckTien: coPct ? "" : s(p.discount),
          }));
  const lines = linesGoc.map((l) => (maUpsale.has(l.productId) ? { ...l, upsale: true } : l));
  return {
    name: String(addr.name ?? ""),
    mobile: String(addr.mobile ?? ""),
    address: String(addr.address ?? ""),
    cityId: s(addr.cityId),
    districtId: s(addr.districtId),
    wardId: s(addr.wardId),
    locationVersion: addr.locationVersion === "v2" ? "v2" : "v1",
    lines,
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
