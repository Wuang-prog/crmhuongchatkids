import { gopNhan } from "@/lib/don-ctv-thuan";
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
  // Tài khoản kế toán Nhanh NHẬN tiền (02/10/2026) — Nhanh bắt buộc khi có cọc/CK, thiếu là
  // từ chối cả đơn ("Bạn chưa chọn tài khoản đặt cọc"). Danh sách: lib/tai-khoan-nhan-nhanh.ts.
  depositAccountId?: number | null;
  /** Bộ mã địa giới: "v1" 3 cấp (mặc định) · "v2" 2 cấp Tỉnh/TP → Phường/Xã (02/10/2026). */
  locationVersion?: "v1" | "v2";
  transferAccountId?: number | null;
  sendCarrierType?: 1 | 2; // 1 = dùng kết nối Nhanh; 2 = tài khoản VC riêng
  carrierId?: number | null; // 12 = Tự vận chuyển
  carrierServiceId?: number | null;
  depotId?: number | null;
  customerNote?: string | null; // ghi chú khách (in trên đơn) → description
  internalNote?: string | null; // ghi chú nội bộ → privateDescription (kèm tên sale)
  /** Nhãn khách: "Khách nội" (Hà Nội) | "Khách tỉnh" — kho/VC nhìn để chọn tuyến. */
  customerTag?: string | null;
  /** Nhãn Nhanh thêm (id) — đơn CTV: nhãn "CTV" + "CTV <MÃ>" (lib/don-ctv.ts, 10/11/2026). */
  extraTagIds?: number[];
  // v3: mỗi dòng cần id = productId thật trên Nhanh (từ picker mã SP → nhanh_products).
  productList: {
    name: string;
    quantity: number;
    /** NGUYÊN GIÁ 1 đơn vị (chưa trừ chiết khấu) — Nhanh hiện đúng giá gốc trên đơn. */
    price: number | null;
    /**
     * Tiền chiết khấu của CẢ DÒNG (đồng). Nhanh tính totalAmount = price×SL − discount.
     * ⚠️ Đọc RA từ Nhanh, `discount` lại là tiền giảm MỖI ĐƠN VỊ (= trường này ÷ SL) —
     * kiểm chứng bằng đơn test 839863642. Đừng lấy số đọc ra gửi thẳng lại.
     */
    discount?: number | null;
    nhanhProductId?: number | null;
    /** KL 1 đơn vị (gram) từ danh mục Nhanh — hãng VC tính phí ship theo cân nặng. */
    weight?: number | null;
    /** Ghi chú DÒNG trên Nhanh (products[].description) — dòng upsale ghi "Upsale – <NV>" (16/11/2026). */
    description?: string | null;
  }[];
};

// NHÃN KHÁCH → tagIds thật của Nhanh (business 209643, đã kiểm chứng 27/08/2026 bằng
// order/tags + order/edit: gán tagIds=[4] → đọc lại tags=[{id:4,"Khách nội"}]).
// Đội vận hành báo "Thiếu nhãn khách" vì trước đây nhãn chỉ nhét vào privateDescription
// ("[Khách nội]"), KHÔNG vào field Nhãn thật. Giờ set đúng info.tagIds.
const NHAN_KHACH_NOI_ID = 4; // "Khách nội" — nội thành Hà Nội (tự vận chuyển)
const NHAN_KHACH_TINH_ID = 5; // "Khách tỉnh" — tỉnh khác/ngoài thành (J&T)
function tagIdsTheoNhan(tag: string | null | undefined): number[] {
  if (tag === "Khách nội") return [NHAN_KHACH_NOI_ID];
  if (tag === "Khách tỉnh") return [NHAN_KHACH_TINH_ID];
  return [];
}

/**
 * Ghi chú nội bộ gửi Nhanh = ĐÚNG chữ sale gõ (chủ 10/11/2026: ô này chỉ để lệnh chuyển khoản
 * và lưu ý đặc biệt cho kho). Không tự ghép "[Khách tỉnh]", "Sale: …", "CK …" nữa — nhãn đã
 * đi field Nhãn thật (tagIds), chiết khấu đã có ở dòng SP.
 */
function privateNote(input: { internalNote?: string | null }): string {
  return input.internalNote?.trim() ?? "";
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
      // NHÃN KHÁCH thật (Khách nội / Khách tỉnh) — sửa lỗi "Thiếu nhãn khách".
      ...(gopNhan(tagIdsTheoNhan(input.customerTag), input.extraTagIds).length
        ? { tagIds: gopNhan(tagIdsTheoNhan(input.customerTag), input.extraTagIds) }
        : {}),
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
      // Địa chỉ 2 cấp (v2) KHÔNG có Quận/Huyện — không gửi districtId.
      ...(input.locationVersion === "v2" ? {} : { districtId: num(input.customerDistrictId) }),
      wardId: num(input.customerWardId),
      // Bộ mã địa giới: "v1" = 3 cấp cũ (Tỉnh/Huyện/Xã, Nhanh khuyên dùng) · "v2" = 2 cấp mới.
      locationVersion: input.locationVersion === "v2" ? "v2" : "v1",
    },
    // ════ HÃNG VẬN CHUYỂN ════
    //
    // 26/08/2026 — KHÔNG GỬI KHỐI `carrier` KHI ĐI HÃNG NGOÀI.
    //
    // Vì sao đổi: Nhanh từ chối MỌI đơn đi hãng ngoài với
    //   ERR_INVALID_FORM_FIELDS: "carrier.accountId không hợp lệ",
    //                            "carrier.serviceCode không hợp lệ"
    // Hai trường đó KHÔNG lấy được từ đâu: /shipping/carrier chỉ trả
    // {id, name, logo, status, shortName, services[{id,name,description}]} — đã gọi
    // thật để kiểm, không có accountId, không có serviceCode. Và trong 7.018 đơn của
    // hệ thống, `serviceCode` xuất hiện 0 lần.
    //
    // Cách shop THẬT SỰ làm: 885/888 đơn đi JT Express đều có sendCarrierType = 2,
    // tức đơn được tạo trước rồi KHO mới đẩy sang hãng bằng tài khoản riêng của shop.
    // Nên CRM chỉ cần tạo đơn kèm phí ship + khối lượng; việc gán hãng để kho làm
    // trong Nhanh, đúng quy trình đang chạy.
    //
    // "Tự vận chuyển" (id 12) giữ nguyên đường cũ — đó là hãng DUY NHẤT từng lên đơn
    // thành công qua CRM (12/08), không đụng vào.
    ...(input.carrierId === 12
      ? {
          carrier: {
            sendCarrierType: input.sendCarrierType ?? 1,
            id: input.carrierId,
            ...(input.carrierServiceId
              ? { serviceId: input.carrierServiceId }
              : {}),
            customerShipFee: num(input.shipFee),
            ...(totalWeight(input) > 0
              ? { orderPackage: { weight: totalWeight(input) } }
              : {}),
          },
        }
      : {
          // Hãng ngoài: chỉ mang phí ship + khối lượng, kho tự chọn hãng.
          ...(num(input.shipFee) > 0
            ? { customerShipFee: num(input.shipFee) }
            : {}),
          ...(totalWeight(input) > 0
            ? { orderPackage: { weight: totalWeight(input) } }
            : {}),
        }),
    payment: {
      depositAmount: num(input.moneyDeposit),
      transferAmount: num(input.moneyTransfer),
      ...(num(input.moneyDeposit) > 0 && num(input.depositAccountId) > 0
        ? { depositAccountId: num(input.depositAccountId) }
        : {}),
      ...(num(input.moneyTransfer) > 0 && num(input.transferAccountId) > 0
        ? { transferAccountId: num(input.transferAccountId) }
        : {}),
    },
    products: input.productList.map((p) => ({
      // v3 cần productId THẬT (nhanh_products); null → 0, Nhanh sẽ từ chối (đúng: buộc
      id: num(p.nhanhProductId),
      name: p.name,
      quantity: p.quantity,
      price: p.price ?? 0,
      // Chiết khấu cả dòng — chỉ gửi khi có, để đơn không CK giữ payload y như cũ.
      ...(num(p.discount) > 0 ? { discount: num(p.discount) } : {}),
      ...(p.description ? { description: p.description } : {}),
    })),
  };
}
