import { describe, it, expect } from "vitest";
import {
  buildNhanhV2Payload,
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

describe("bất biến TIỀN v2 ≡ v3 (số hàng/cọc/CK/ship phải khớp để COD 2 API trùng)", () => {
  const v2 = buildNhanhV2Payload(base) as Record<string, unknown>;
  const v3 = buildNhanhV3Payload(base) as {
    payment: Record<string, unknown>;
    carrier: Record<string, unknown>;
    products: Array<Record<string, unknown>>;
  };
  it("giá hàng khớp", () => {
    const v2products = v2.productList as Array<{ price: number }>;
    expect(v3.products[0].price).toBe(v2products[0].price);
  });
  it("cọc khớp", () => {
    expect(v3.payment.depositAmount).toBe(v2.moneyDeposit);
  });
  it("CK khớp", () => {
    expect(v3.payment.transferAmount).toBe(v2.moneyTransfer);
  });
  it("phí ship khớp", () => {
    expect(v3.carrier.customerShipFee).toBe(v2.customerShipFee);
  });
});

describe("buildNhanhV2Payload — id dòng SP (an toàn cho đơn combo)", () => {
  it("đơn 1 SP KHÔNG chọn mã → id = mã đơn (GIỮ hành vi đã chạy thật)", () => {
    const p = buildNhanhV2Payload({
      ...base,
      productList: [{ name: "dk3", quantity: 1, price: 390000 }],
    }) as { productList: Array<{ id: string }> };
    expect(p.productList[0].id).toBe("514");
  });
  it("có chọn mã → id = productId THẬT (Nhanh trừ kho đúng)", () => {
    const p = buildNhanhV2Payload({
      ...base,
      productList: [{ name: "Canxi", quantity: 1, price: 390000, nhanhProductId: 25 }],
    }) as { productList: Array<{ id: string }> };
    expect(p.productList[0].id).toBe("25");
  });
  it("combo nhiều SP KHÔNG chọn mã → id KHÁC NHAU từng dòng", () => {
    const p = buildNhanhV2Payload({
      ...base,
      productList: [
        { name: "A", quantity: 1, price: 100000 },
        { name: "B", quantity: 1, price: 200000 },
      ],
    }) as { productList: Array<{ id: string }> };
    const ids = p.productList.map((x) => x.id);
    expect(new Set(ids).size).toBe(2); // không trùng
    expect(ids).toEqual(["514-1", "514-2"]);
  });
  it("combo có chọn mã → mỗi dòng productId riêng", () => {
    const p = buildNhanhV2Payload({
      ...base,
      productList: [
        { name: "Canxi", quantity: 1, price: 2480000, nhanhProductId: 25 },
        { name: "D3K2", quantity: 1, price: 2480000, nhanhProductId: 246 },
      ],
    }) as { productList: Array<{ id: string }> };
    expect(p.productList.map((x) => x.id)).toEqual(["25", "246"]);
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
