import { describe, it, expect } from "vitest";
import { batDauSuaDonTuRequest } from "@/lib/bat-dau-sua-don";

/** Request v3 thật (khuôn buildNhanhV3Payload) → dữ liệu điền sẵn hộp thoại SỬA ĐƠN. */
const REQ = {
  info: {
    type: 1,
    saleId: 3666391,
    description: "Giao giờ hành chính",
    tagIds: [4],
  },
  channel: { appOrderId: "5561", sourceName: "TLsale" },
  shippingAddress: {
    name: "Chị Hoa",
    mobile: "0900000195",
    address: "Số 5 ngõ 12 Cầu Giấy",
    cityId: 2,
    districtId: 5,
    wardId: 56,
    locationVersion: "v1",
  },
  customerShipFee: 30000,
  payment: { depositAmount: 0, transferAmount: 0 },
  products: [
    { id: 25, quantity: 2, price: 495000, discount: 0 },
    { id: 0, quantity: 1, price: 0 }, // dòng lỗi (không mã) phải bị bỏ
  ],
};

describe("batDauSuaDonTuRequest", () => {
  it("điền đủ tên/SĐT/địa chỉ/ID địa giới/dòng SP/phí ship; bỏ dòng không mã", () => {
    const r = batDauSuaDonTuRequest(REQ, null);
    expect(r).not.toBeNull();
    expect(r!.name).toBe("Chị Hoa");
    expect(r!.mobile).toBe("0900000195");
    expect(r!.cityId).toBe("2");
    expect(r!.districtId).toBe("5");
    expect(r!.wardId).toBe("56");
    expect(r!.lines).toEqual([
      { productId: "25", qty: "2", price: "495000", ckTien: "" },
    ]);
    expect(r!.shipFee).toBe("30000");
    expect(r!.deposit).toBe("");
    expect(r!.customerNote).toBe("Giao giờ hành chính");
    expect(r!.ckPct).toBe("");
  });

  it("có CK % cả đơn → điền % và KHÔNG điền CK tiền dòng (tránh tính đôi)", () => {
    const req = {
      ...REQ,
      products: [{ id: 25, quantity: 2, price: 495000, discount: 49500 }],
    };
    const r = batDauSuaDonTuRequest(req, 5)!;
    expect(r.ckPct).toBe("5");
    expect(r.lines[0].ckTien).toBe("");
    const r2 = batDauSuaDonTuRequest(req, null)!;
    expect(r2.lines[0].ckTien).toBe("49500");
  });

  it("đơn đã bị sửa trên Nhanh → điền dòng SP theo bản Nhanh (giá mới, SP thêm, CK dòng)", () => {
    const res = {
      products: [
        { id: 25, quantity: 2, price: 450000, totalAmount: 850000 },
        { id: 31, quantity: 1, price: 120000, totalAmount: 120000 },
      ],
    };
    const r = batDauSuaDonTuRequest(REQ, null, res)!;
    expect(r.lines).toEqual([
      { productId: "25", qty: "2", price: "450000", ckTien: "50000" },
      { productId: "31", qty: "1", price: "120000", ckTien: "" },
    ]);
    // Bản Nhanh không có dòng SP (phản hồi lúc tạo) → vẫn theo request.
    expect(batDauSuaDonTuRequest(REQ, null, { orderId: 1 })!.lines[0].price).toBe("495000");
  });

  it("request rỗng/không phải object → null", () => {
    expect(batDauSuaDonTuRequest(null, null)).toBeNull();
    expect(batDauSuaDonTuRequest("x", null)).toBeNull();
  });
});
