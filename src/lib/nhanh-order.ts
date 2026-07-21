// ════════════════════════════════════════════════════════════════════════════
// LỚP MAP PAYLOAD NHANH.VN — TẤT CẢ tên field Nhanh gom Ở ĐÂY (không rải rác trong
// UI). UI chỉ làm việc với `NhanhOrderInput` (khái niệm CRM); đổi sang API v3 sau
// này chỉ sửa file NÀY, không đụng dialog/route.
//
// Đang dùng: API v2 classic (open.nhanh.vn/api/order/add) — flat fields, địa chỉ
// theo TÊN, không gắn tag. Quyết định: công ty chưa chốt cần tag hay không → tạm v2.
//
// ─── GHI CHÚ CHUYỂN v3 (khi công ty cần Nhãn khách / địa chỉ chuẩn ID) ──────────
// Chỉ sửa TRONG FILE NÀY:
//  • URL: https://pos.open.nhanh.vn/v3.0/order/add · auth Bearer (đã có ở nhanh.ts).
//  • Body PHẲNG → LỒNG: {info:{saleId,createdById,description,privateDescription,
//    tagIds,depotId}, shippingAddress:{name,mobile,cityId,districtId,wardId,address},
//    carrier:{sendCarrierType,id,serviceId,customerShipFee}, products:[{id,price,
//    quantity}], payment:{depositAmount,transferAmount}}.
//  • Địa chỉ: v3 cần cityId/districtId/wardId (tra /v3.0/shipping/location) thay vì tên.
//  • Nhãn khách: v3 có info.tagIds (array ID) — v2 KHÔNG có (đang bỏ qua).
//  • saleId: v3 info.saleId (int) — xem placeholder bên dưới.
// ════════════════════════════════════════════════════════════════════════════

export type NhanhOrderInput = {
  appOrderId: string; // mã đơn phía CRM (= lead id)
  customerName: string;
  customerMobile: string;
  customerAddress: string | null;
  customerCityName?: string | null;
  customerDistrictName?: string | null;
  customerWardName?: string | null;
  // Mã NV Nhanh CỐ ĐỊNH cấp project (vd "TLsale" → id sau khi tra /api/user/index).
  // Công ty dùng 1 mã chung cho mọi đơn, KHÔNG đẩy tên sale từng người.
  nhanhSaleId?: number | null;
  trafficSource: string; // nguồn đơn (text) — đã derive từ source_meta, sale sửa được
  codMoney: number | null;
  shipFee?: number | null;
  moneyDeposit?: number | null; // tiền cọc
  moneyTransfer?: number | null; // tiền CK/quẹt thẻ trước
  sendCarrierType?: 1 | 2; // 1 = dùng kết nối Nhanh; 2 = tài khoản VC riêng
  carrierId?: number | null; // 12 = Tự vận chuyển
  carrierServiceId?: number | null;
  depotId?: number | null;
  customerNote?: string | null; // ghi chú khách (in trên đơn) → description
  internalNote?: string | null; // ghi chú nội bộ → privateDescription (kèm tên sale)
  productList: { name: string; quantity: number; price: number | null }[];
};

/** Nguồn đơn (source_meta) → text trafficSource, theo config sửa được ở admin. */
export function deriveTrafficSource(
  sourceMeta: Record<string, unknown> | null,
  settings: { sourceFacebook: string; sourceDefault: string; sourceImported: string },
): string {
  const m = sourceMeta ?? {};
  if (m.imported === true) return settings.sourceImported;
  const utm = typeof m.utm_source === "string" ? m.utm_source.toLowerCase() : "";
  const isFacebook =
    Boolean(m.campaign_id) ||
    utm === "facebook" ||
    utm === "fb" ||
    utm === "ig" ||
    utm === "instagram";
  return isFacebook ? settings.sourceFacebook : settings.sourceDefault;
}

/** Map NhanhOrderInput → body v2 order/add (flat). ĐỔI v3 = sửa hàm này (xem đầu file). */
export function buildNhanhV2Payload(
  input: NhanhOrderInput,
): Record<string, unknown> {
  return {
    id: input.appOrderId, // mã đơn của mình (chống trùng phía Nhanh)
    customerName: input.customerName,
    customerMobile: input.customerMobile,
    customerAddress: input.customerAddress ?? "",
    customerCityName: input.customerCityName ?? "",
    customerDistrictName: input.customerDistrictName ?? "",
    customerWardLocationName: input.customerWardName ?? "",
    trafficSource: input.trafficSource,
    // Thu hộ khi giao. COD Nhanh KHÔNG có field riêng → tự tính = tổng productList
    // − moneyDeposit − moneyTransfer (+ customerShipFee khách trả). Vì thế productList
    // price PHẢI khớp "tiền hàng" để COD Nhanh = codAmount lưu ở CRM.
    paymentMethod: "COD",
    moneyTransfer: input.moneyTransfer ?? 0,
    moneyDeposit: input.moneyDeposit ?? 0,
    customerShipFee: input.shipFee ?? 0,
    ...(input.depotId ? { depotId: input.depotId } : {}),
    ...(input.carrierId
      ? {
          sendCarrierType: input.sendCarrierType ?? 1,
          carrierId: input.carrierId, // 12 = Tự vận chuyển
          ...(input.carrierServiceId
            ? { carrierServiceId: input.carrierServiceId }
            : {}),
        }
      : {}),
    // Ghi chú khách (in đơn) vs nội bộ — 2 field tách bạch của Nhanh.
    description: input.customerNote ?? "",
    privateDescription: input.internalNote?.trim() || "",
    // Nhân viên bán: 1 mã CỐ ĐỊNH cấp project (vd "TLsale"). saleId là int → cần tra
    // id từ /api/user/index (làm khi có token); chưa có id thì bỏ qua (đơn không gán NV).
    ...(input.nhanhSaleId ? { saleId: input.nhanhSaleId } : {}),
    productList: input.productList.map((p) => ({
      id: String(input.appOrderId), // v2 cần id SP (mã của mình) — tạm dùng mã đơn
      name: p.name,
      quantity: p.quantity,
      price: p.price ?? 0,
    })),
  };
}
