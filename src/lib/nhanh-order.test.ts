import { describe, it, expect } from "vitest";
import {
  buildNhanhV3Payload,
  deriveTrafficSource,
  type NhanhOrderInput,
} from "./nhanh-order";

// Đơn mẫu đầy đủ: hàng 390k, ship 20k, cọc 50k → COD (tính ngoài) = 360k.
const base: NhanhOrderInput = {
  appOrderId: "514",
  customerName: "Vũ Thị Thắm",
  customerMobile: "0852513886",
  customerAddress: "UBND xã Đồng Sơn",
  customerCityName: "Nam Định",
  customerDistrictName: "Nam Trực",
  customerWardName: "Đồng Sơn",
  customerCityId: 258,
  customerDistrictId: 424,
  customerWardId: 4523,
  nhanhSaleId: 3666391,
  trafficSource: "TLsale",
  trafficSourceId: 31,
  codMoney: 360000,
  shipFee: 20000,
  moneyDeposit: 50000,
  moneyTransfer: 0,
  sendCarrierType: 1,
  carrierId: 12,
  carrierServiceId: null,
  depotId: 216221,
  customerNote: "Giao giờ hành chính",
  internalNote: "CSKH",
  productList: [{ name: "Canxi Hàn", quantity: 1, price: 390000, nhanhProductId: 25 }],
};

describe("buildNhanhV3Payload — cấu trúc lồng đúng đặc tả v3", () => {
  const p = buildNhanhV3Payload(base) as {
    info: Record<string, unknown>;
    shippingAddress: Record<string, unknown>;
    carrier: Record<string, unknown>;
    payment: Record<string, unknown>;
    products: Array<Record<string, unknown>>;
  };

  it("gom địa chỉ theo ID (v3), KHÔNG dùng tên", () => {
    expect(p.shippingAddress.cityId).toBe(258);
    expect(p.shippingAddress.districtId).toBe(424);
    expect(p.shippingAddress.wardId).toBe(4523);
    expect(p.shippingAddress.name).toBe("Vũ Thị Thắm");
    expect(p.shippingAddress.mobile).toBe("0852513886");
  });

  it("product mang productId THẬT (không phải mã đơn như v2)", () => {
    expect(p.products[0].id).toBe(25);
    expect(p.products[0].price).toBe(390000);
    expect(p.products[0].quantity).toBe(1);
  });

  it("payment tách cọc/CK; nguồn + NV + kho vào info", () => {
    expect(p.payment.depositAmount).toBe(50000);
    expect(p.payment.transferAmount).toBe(0);
    expect(p.info.saleId).toBe(3666391);
    expect(p.info.depotId).toBe(216221);
    expect(p.info.trafficSourceId).toBe(31);
  });

  it("carrier gói riêng với phí ship khách trả", () => {
    expect(p.carrier.id).toBe(12);
    expect(p.carrier.sendCarrierType).toBe(1);
    expect(p.carrier.customerShipFee).toBe(20000);
  });

  it("thiếu ID địa chỉ / productId → 0 (buộc Nhanh từ chối, không giao mù)", () => {
    const bare = buildNhanhV3Payload({
      ...base,
      customerCityId: null,
      customerWardId: null,
      productList: [{ name: "X", quantity: 1, price: 100000 }],
    }) as { shippingAddress: Record<string, unknown>; products: Array<Record<string, unknown>> };
    expect(bare.shippingAddress.cityId).toBe(0);
    expect(bare.shippingAddress.wardId).toBe(0);
    expect(bare.products[0].id).toBe(0);
  });
});

describe("buildNhanhV3Payload — field bắt buộc theo tài liệu Nhanh v3", () => {
  const p = buildNhanhV3Payload(base) as Record<string, unknown>;

  it("mã đơn CRM nằm ở channel.appOrderId (Nhanh chặn trùng theo appId + appOrderId)", () => {
    const channel = p.channel as Record<string, unknown>;
    expect(channel.appOrderId).toBe(String(base.appOrderId));
  });

  it("info.type = 1 (đơn bán hàng) — thiếu thì Nhanh từ chối", () => {
    expect((p.info as Record<string, unknown>).type).toBe(1);
  });

  it("shippingAddress.locationVersion = 'v1' (bộ mã địa giới 3 cấp)", () => {
    expect((p.shippingAddress as Record<string, unknown>).locationVersion).toBe("v1");
  });

  it("khối lượng nằm trong carrier.orderPackage.weight", () => {
    const withWeight = buildNhanhV3Payload({
      ...base,
      carrierId: 24,
      productList: [{ name: "SP", quantity: 2, price: 100000, nhanhProductId: 5, weight: 300 }],
    }) as Record<string, unknown>;
    const carrier = withWeight.carrier as Record<string, unknown>;
    expect((carrier.orderPackage as Record<string, unknown>).weight).toBe(600);
  });

  it("không biết khối lượng → KHÔNG gửi orderPackage (để Nhanh tự áp mặc định)", () => {
    const noWeight = buildNhanhV3Payload({
      ...base,
      carrierId: 24,
      productList: [{ name: "SP", quantity: 1, price: 100000, nhanhProductId: 5 }],
    }) as Record<string, unknown>;
    expect((noWeight.carrier as Record<string, unknown>).orderPackage).toBeUndefined();
  });
});

describe("deriveTrafficSource giữ nguyên (dùng chung v2/v3)", () => {
  const cfg = {
    sourceFacebook: "Facebook",
    sourceDefault: "TLsale",
    sourceImported: "Import",
  };
  it("có campaign_id → Facebook", () => {
    expect(deriveTrafficSource({ campaign_id: "123" }, cfg)).toBe("Facebook");
  });
  it("imported → nguồn import", () => {
    expect(deriveTrafficSource({ imported: true }, cfg)).toBe("Import");
  });
  it("không rõ → mặc định", () => {
    expect(deriveTrafficSource(null, cfg)).toBe("TLsale");
  });
});

describe("carrier — sendCarrierType phải khớp cách shop gửi hàng thật", () => {
  // `base` có sẵn sendCarrierType: 1 — phải BỎ đi để kiểm đúng mặc định tự suy ra,
  // vì luồng thật (ship-actions) KHÔNG truyền trường này (đã kiểm: không có dòng nào).
  const donVoiHang = (carrierId: number, serviceId?: number) =>
    (buildNhanhV3Payload({
      ...base,
      sendCarrierType: undefined,
      carrierId,
      carrierServiceId: serviceId ?? null,
    }).carrier ?? {}) as Record<string, unknown>;

  it("JT Express (24) → sendCarrierType 2, KHÔNG gửi serviceId", () => {
    // 501 đơn JT thật của shop đều là type 2 / service.id 0 — shop dùng tài khoản JT
    // riêng nên Nhanh không định giá. Gửi type 1 thì Nhanh trả "Không có bảng giá phù
    // hợp" và sale không lên được đơn nào (11/08/2026).
    const c = donVoiHang(24, 68);
    expect(c.sendCarrierType).toBe(2);
    expect(c.serviceId).toBeUndefined();
  });

  it("Tự vận chuyển (12) → sendCarrierType 1", () => {
    expect(donVoiHang(12).sendCarrierType).toBe(1);
  });

  it("Tự vận chuyển có chọn dịch vụ → GỬI kèm serviceId", () => {
    // Đi qua kết nối Nhanh thì Nhanh cần biết dịch vụ để tra bảng giá.
    expect(donVoiHang(12, 24).serviceId).toBe(24);
  });

  it("mọi hãng ngoài đều là type 2 (Viettel Post, GHN, Best…)", () => {
    for (const id of [2, 5, 26, 29, 22]) {
      expect(donVoiHang(id, 100).sendCarrierType).toBe(2);
    }
  });

  it("gọi tay ép sendCarrierType thì tôn trọng lựa chọn đó", () => {
    const c = (buildNhanhV3Payload({
      ...base,
      carrierId: 24,
      sendCarrierType: 1,
      carrierServiceId: 68,
    }).carrier ?? {}) as Record<string, unknown>;
    expect(c.sendCarrierType).toBe(1);
    expect(c.serviceId).toBe(68);
  });
});
