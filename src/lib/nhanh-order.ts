// ════════════════════════════════════════════════════════════════════════════
// LỚP MAP PAYLOAD NHANH.VN — TẤT CẢ tên field Nhanh gom Ở ĐÂY (không rải rác trong
// UI). UI chỉ làm việc với `NhanhOrderInput` (khái niệm CRM); đổi sang API v3 sau
// này chỉ sửa file NÀY, không đụng dialog/route.
//
//
// ─── GHI CHÚ CHUYỂN v3 (khi công ty cần Nhãn khách / địa chỉ chuẩn ID) ──────────
// Chỉ sửa TRONG FILE NÀY:
//  • URL: https://pos.open.nhanh.vn/v3.0/order/add · auth Bearer (đã có ở nhanh.ts).
//  • Body PHẲNG → LỒNG: {info:{saleId,createdById,description,privateDescription,
//    tagIds,depotId}, shippingAddress:{name,mobile,cityId,districtId,wardId,address},
//    carrier:{sendCarrierType,id,serviceId,customerShipFee}, products:[{id,price,
//    quantity}], payment:{depositAmount,transferAmount}}.
//  • Địa chỉ: v3 cần cityId/districtId/wardId (tra /v3.0/shipping/location) thay vì tên.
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
  // Tỉnh/Quận/Phường tra bảng nhanh_locations.
  customerCityId?: number | null;
  customerDistrictId?: number | null;
  customerWardId?: number | null;
  // Mã NV Nhanh CỐ ĐỊNH cấp project (vd "TLsale" → id sau khi tra /api/user/index).
  // Công ty dùng 1 mã chung cho mọi đơn, KHÔNG đẩy tên sale từng người.
  nhanhSaleId?: number | null;
  trafficSource: string; // nguồn đơn (text) — đã derive từ source_meta, sale sửa được
  trafficSourceId?: number | null; // ID nguồn đơn trên Nhanh (TLsale = 31).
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
 * order/add không có field nhãn chính thức, đoán bừa field lạ có thể khiến Nhanh từ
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

/** Tổng khối lượng đơn (gram). 0 = không biết → không gửi, để Nhanh tự áp mặc định. */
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


// ════════════════════════════════════════════════════════════════════════════
// v3 order/add — build body LỒNG . CHƯA nối vào runtime: hàm này
// chỉ được test unit + gọi khi flip cờ sau BƯỚC C (chạy thử 1 đơn thật có chủ đứng cùng).
// products price = tiền hàng để 2 bên khớp).
//
// ⚠️ FIELD CẦN XÁC NHẬN Ở ĐƠN THẬT (BƯỚC C) — đánh dấu để review, KHÔNG coi là chân lý:
//    info — CHƯA chắc, phải soi response đơn thử.
//  • trafficSource: `info.trafficSourceId` (int 31) + `channel.sourceName`.
//  • products[].id: cần productId THẬT. Thiếu id → Nhanh từ chối. Vì thế picker mã SP (nhanh_products) là điều kiện tiên quyết.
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
            /**
             * 11/08/2026 — `sendCarrierType` PHẢI khớp cách shop thật sự gửi hàng.
             *
             * 1 = đi qua KẾT NỐI CỦA NHANH (Nhanh tự tra bảng giá của mình)
             * 2 = shop dùng TÀI KHOẢN VẬN CHUYỂN RIÊNG (Nhanh không định giá)
             *
             * Code cũ luôn gửi 1. Với "Tự vận chuyển" thì đúng nên không ai phát hiện,
             * nhưng lần đầu sale chọn JT Express thì Nhanh trả "Không có bảng giá phù
             * hợp" — vì shop không mua cước qua Nhanh.
             * Bằng chứng: 501 đơn JT THẬT của shop đều có sendCarrierType = 2 và
             * service.id = 0; 2 đơn "Tự vận chuyển" có sendCarrierType = 1.
             */
            sendCarrierType:
              input.sendCarrierType ?? (input.carrierId === 12 ? 1 : 2),
            id: input.carrierId,
            // Chỉ gửi mã dịch vụ khi đi qua kết nối của Nhanh. Dùng tài khoản riêng thì
            // dịch vụ do shop chọn bên hãng, gửi kèm là thừa (đơn thật đều để 0).
            ...(input.carrierServiceId &&
            (input.sendCarrierType ?? (input.carrierId === 12 ? 1 : 2)) === 1
              ? { serviceId: input.carrierServiceId }
              : {}),
            customerShipFee: num(input.shipFee),
            // KHỐI LƯỢNG nằm trong carrier.orderPackage (v3), không phải field weight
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
      id: num(p.nhanhProductId),
      name: p.name,
      quantity: p.quantity,
      price: p.price ?? 0,
    })),
  };
}
