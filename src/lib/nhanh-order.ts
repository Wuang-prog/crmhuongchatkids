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
  // ID địa giới cho v3 (bắt buộc ở v3 order/add; v2 dùng TÊN nên bỏ qua). Lấy từ picker
  // Tỉnh/Quận/Phường tra bảng nhanh_locations.
  customerCityId?: number | null;
  customerDistrictId?: number | null;
  customerWardId?: number | null;
  // Mã NV Nhanh CỐ ĐỊNH cấp project (vd "TLsale" → id sau khi tra /api/user/index).
  // Công ty dùng 1 mã chung cho mọi đơn, KHÔNG đẩy tên sale từng người.
  nhanhSaleId?: number | null;
  trafficSource: string; // nguồn đơn (text) — đã derive từ source_meta, sale sửa được
  trafficSourceId?: number | null; // v3 dùng ID (TLsale = 31); v2 dùng tên.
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
  /** Nhãn khách: "Khách nội" (Hà Nội) | "Khách tỉnh" — kho/VC nhìn để chọn tuyến. */
  customerTag?: string | null;
  // v3: mỗi dòng cần id = productId thật trên Nhanh (từ picker mã SP → nhanh_products).
  productList: {
    name: string;
    quantity: number;
    price: number | null;
    nhanhProductId?: number | null;
    /** KL 1 đơn vị (gram) từ danh mục Nhanh — hãng VC tính phí ship theo cân nặng. */
    weight?: number | null;
  }[];
};

/**
 * Ghi chú nội bộ gửi Nhanh = "[Nhãn] ghi chú". Nhãn đi kèm ĐÂY thay vì field tag riêng:
 * order/add v2 không có field nhãn chính thức, đoán bừa field lạ có thể khiến Nhanh từ
 * chối CẢ ĐƠN (tiền thật). Cách này hiện ngay trên đơn cho kho/VC đọc, không rủi ro.
 */
function privateNote(input: {
  internalNote?: string | null;
  customerTag?: string | null;
}): string {
  const tag = input.customerTag?.trim();
  const note = input.internalNote?.trim() ?? "";
  return tag ? `[${tag}]${note ? ` ${note}` : ""}` : note;
}

/** Tổng khối lượng đơn (gram) — dùng cho cả v2 và v3. 0 = không biết, sẽ không gửi. */
export function totalWeight(input: {
  productList: { quantity: number; weight?: number | null }[];
}): number {
  return input.productList.reduce(
    (sum, p) => sum + Math.max(0, Math.round(p.weight ?? 0)) * Math.max(0, p.quantity),
    0,
  );
}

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
    // KHỐI LƯỢNG đơn (gram) = Σ(KL 1 đơn vị × SL). Hãng VC tính phí ship theo cân nặng;
    // thiếu thì Nhanh lấy mặc định → phí ship sai. Chỉ gửi khi biết (>0).
    ...(totalWeight(input) > 0 ? { weight: totalWeight(input) } : {}),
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
    privateDescription: privateNote(input),
    // Nhân viên bán: 1 mã CỐ ĐỊNH cấp project (vd "TLsale"). saleId là int → cần tra
    // id từ /api/user/index (làm khi có token); chưa có id thì bỏ qua (đơn không gán NV).
    ...(input.nhanhSaleId ? { saleId: input.nhanhSaleId } : {}),
    // id mỗi dòng SP PHẢI KHÁC NHAU khi khách mua nhiều mã (trước đây mọi dòng cùng =
    // mã đơn → Nhanh gộp/từ chối). Ưu tiên productId THẬT (sale chọn mã → Nhanh trừ kho
    // đúng). ĐƠN 1 SP KHÔNG chọn mã: GIỮ NGUYÊN id = mã đơn (hành vi đã chạy thật, an
    // toàn). Nhiều SP không chọn mã: mã đơn + hậu tố dòng (duy nhất).
    productList: input.productList.map((p, i) => ({
      id:
        p.nhanhProductId != null
          ? String(p.nhanhProductId)
          : input.productList.length === 1
            ? String(input.appOrderId)
            : `${input.appOrderId}-${i + 1}`,
      name: p.name,
      quantity: p.quantity,
      price: p.price ?? 0,
    })),
  };
}

// ════════════════════════════════════════════════════════════════════════════
// v3 order/add — build body LỒNG (v2 EOL 31/08/2026). CHƯA nối vào runtime: hàm này
// chỉ được test unit + gọi khi flip cờ sau BƯỚC C (chạy thử 1 đơn thật có chủ đứng cùng).
// Money semantics GIỮ NGUYÊN như v2 (COD = hàng + ship − cọc, đã tính ở ship-actions;
// products price = tiền hàng để 2 bên khớp).
//
// ⚠️ FIELD CẦN XÁC NHẬN Ở ĐƠN THẬT (BƯỚC C) — đánh dấu để review, KHÔNG coi là chân lý:
//  • Vị trí "mã đơn của mình" (chống trùng): v2 field `id`. v3 giả định `externalId` ở
//    info — CHƯA chắc, phải soi response đơn thử.
//  • trafficSource: v3 giả định `info.trafficSourceId` (int 31). Nếu v3 vẫn nhận tên thì
//    đổi lại `trafficSource`.
//  • products[].id: v3 cần productId THẬT (không phải mã đơn). Thiếu id → v3 nhiều khả
//    năng từ chối. Vì thế picker mã SP (nhanh_products) là điều kiện tiên quyết.
// ════════════════════════════════════════════════════════════════════════════
export function buildNhanhV3Payload(
  input: NhanhOrderInput,
): Record<string, unknown> {
  const num = (v: number | null | undefined): number => v ?? 0;
  return {
    info: {
      // type 1 = đơn BÁN HÀNG (bắt buộc; thiếu thì Nhanh trả "Bạn chưa chọn loại đơn").
      type: 1,
      ...(input.nhanhSaleId ? { saleId: input.nhanhSaleId } : {}),
      ...(input.depotId ? { depotId: input.depotId } : {}),
      ...(input.trafficSourceId
        ? { trafficSourceId: input.trafficSourceId }
        : {}),
      description: input.customerNote ?? "",
      privateDescription: privateNote(input),
    },
    // MÃ ĐƠN CỦA CRM nằm ở channel.appOrderId (theo apidocs.nhanh.vn/v3/order/add).
    // Nhanh CHẶN TRÙNG theo appId + appOrderId → đây chính là lưới chống đơn đôi khi
    // sale bấm lại. (Code cũ để ở info.externalId là ĐOÁN SAI → v3 luôn bị từ chối,
    // mọi đơn rơi xuống v2.)
    channel: {
      appOrderId: String(input.appOrderId),
      ...(input.trafficSource ? { sourceName: input.trafficSource } : {}),
    },
    shippingAddress: {
      name: input.customerName,
      mobile: input.customerMobile,
      address: input.customerAddress ?? "",
      // v3 định vị theo ID (bắt buộc). Thiếu ID → gửi 0, Nhanh báo lỗi rõ (đúng ý:
      // KHÔNG cho lên đơn khi chưa chọn Tỉnh/Quận/Phường, tránh giao nhầm địa chỉ).
      cityId: num(input.customerCityId),
      districtId: num(input.customerDistrictId),
      wardId: num(input.customerWardId),
      // Bộ mã địa giới: "v1" = bộ 3 cấp cũ (Tỉnh/Huyện/Xã) đang dùng.
      locationVersion: "v1",
    },
    ...(input.carrierId
      ? {
          carrier: {
            sendCarrierType: input.sendCarrierType ?? 1,
            id: input.carrierId,
            ...(input.carrierServiceId
              ? { serviceId: input.carrierServiceId }
              : {}),
            customerShipFee: num(input.shipFee),
            // KHỐI LƯỢNG nằm trong carrier.orderPackage (v3), không phải field weight
            // cấp đơn như v2. Hãng VC tính cước theo cân nặng.
            ...(totalWeight(input) > 0
              ? { orderPackage: { weight: totalWeight(input) } }
              : {}),
          },
        }
      : {}),
    payment: {
      depositAmount: num(input.moneyDeposit),
      transferAmount: num(input.moneyTransfer),
    },
    products: input.productList.map((p) => ({
      // v3 cần productId THẬT (nhanh_products); null → 0, Nhanh sẽ từ chối (đúng: buộc
      // chọn mã SP thật, không đẩy mã đơn giả như v2).
      id: num(p.nhanhProductId),
      name: p.name,
      quantity: p.quantity,
      price: p.price ?? 0,
    })),
  };
}
