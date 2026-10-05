import { describe, expect, it } from "vitest";
import { tachDonSan } from "@/lib/don-san-tach";

const don = (o: Record<string, unknown> = {}) => ({
  info: { id: 859425024, createdAt: 1791181131, status: 56 },
  channel: { saleChannel: 42, appOrderId: "261005SKUW8JPK", shopId: "837223358" },
  products: [
    { id: 172, code: "TP00024.G", name: "Gạc hươu non gói lẻ", quantity: 10, price: 42900, totalAmount: 429000 },
    { id: 9, name: "Quà", quantity: 1, price: 0, totalAmount: 0 },
  ],
  carrier: { ecomFee: 105960 },
  payment: { businessPayment: 323040 },
  shippingAddress: { name: "A", address: "B" },
  ...o,
});

describe("tachDonSan", () => {
  it("đơn Shopee: tiền hàng, phí sàn, thực nhận, SL", () => {
    const d = tachDonSan(don(), "da_xac_nhan")!;
    expect(d.san).toBe("shopee");
    expect(d.tienHang).toBe(429000);
    expect(d.phiSan).toBe(105960);
    expect(d.thucNhan).toBe(323040);
    expect(d.soLuong).toBe(11);
    expect(d.maSan).toBe("261005SKUW8JPK");
    expect(d.taoLuc.toISOString()).toBe(new Date(1791181131000).toISOString());
    expect(JSON.stringify(d.raw)).not.toContain("shippingAddress");
  });

  it("không phải sàn / thiếu mã → null", () => {
    expect(tachDonSan(don({ channel: { saleChannel: 1 } }), "da_giao")).toBeNull();
    expect(tachDonSan(don({ info: { createdAt: 1 } }), "da_giao")).toBeNull();
    expect(tachDonSan(null, "da_giao")).toBeNull();
  });
});
