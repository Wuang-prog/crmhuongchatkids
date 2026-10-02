import { describe, expect, it } from "vitest";
import { dongHieuLuc, ghiChuSua, soSanhDon, tienHang } from "./don-nhanh-sua";

const req = { products: [{ id: 186, name: "Canxi Hàn", price: 2480000, quantity: 2 }, { id: 345, price: 0, quantity: 1 }] };
const resGiong = {
  products: [
    { id: 186, name: "Canxi Hàn", price: 2480000, quantity: 2, totalAmount: 4960000 },
    { id: 345, name: "D3K2", price: 0, quantity: 1, totalAmount: 0 },
  ],
  payment: { codAmount: 4960000 },
};

describe("đơn bị sửa trên Nhanh", () => {
  it("bản Nhanh giống bản CRM gửi → không đổi", () => {
    const s = soSanhDon({ rawRequest: req, rawResponse: { orderId: 1 }, codAmount: 4960000 }, resGiong);
    expect(s.doiSp).toBe(false);
    expect(s.doiCod).toBe(false);
    expect(ghiChuSua("1", s, null)).toBeNull();
  });

  it("thêm SP + đổi giá trên Nhanh → phát hiện, tiền mới theo totalAmount", () => {
    const moi = {
      products: [
        { id: 186, name: "Canxi Hàn", price: 2300000, quantity: 2, totalAmount: 4600000 },
        { id: 345, name: "D3K2", price: 0, quantity: 1, totalAmount: 0 },
        { id: 500, name: "Siro", price: 350000, quantity: 1, totalAmount: 350000 },
      ],
      payment: { codAmount: 4950000 },
    };
    const s = soSanhDon({ rawRequest: req, rawResponse: resGiong, codAmount: 4960000 }, moi);
    expect(s).toMatchObject({ doiSp: true, tienCu: 4960000, tienMoi: 4950000, doiCod: true, codMoi: 4950000 });
    expect(ghiChuSua("857", s, "Siro")).toContain("tiền hàng 4.960.000₫ → 4.950.000₫");
  });

  it("thêm quà tặng giá 0 → báo đổi SP, tiền giữ nguyên", () => {
    const moi = { products: [...resGiong.products, { id: 9, name: "Quà", price: 0, quantity: 5, totalAmount: 0 }], payment: { codAmount: 4960000 } };
    const s = soSanhDon({ rawRequest: req, rawResponse: resGiong, codAmount: 4960000 }, moi);
    expect(ghiChuSua("1", s, null)).toContain("đổi SP / SL / quà tặng (tiền hàng giữ 4.960.000₫)");
  });

  it("bản Nhanh không có dòng SP / không có COD → không kết luận", () => {
    const s = soSanhDon({ rawRequest: req, codAmount: 4960000 }, { info: { status: 54 } });
    expect(s.doiSp).toBe(false);
    expect(s.doiCod).toBe(false);
  });

  it("CRM chưa giữ dòng SP (body webhook) → không báo sửa, chỉ đánh dấu thiếu để ghi lặng", () => {
    const s = soSanhDon({ rawResponse: { event: "orderUpdate", data: {} }, codAmount: 4960000 }, resGiong);
    expect(s).toMatchObject({ thieuCu: true, coSpMoi: true, doiSp: false, doiCod: false });
  });

  it("dòng hiệu lực: ưu tiên bản Nhanh, lùi về bản CRM gửi; CK dòng trừ đúng", () => {
    expect(tienHang(dongHieuLuc({ rawRequest: { products: [{ id: 1, price: 100000, quantity: 3, discount: 50000 }] } }))).toBe(250000);
    expect(tienHang(dongHieuLuc({ rawRequest: req, rawResponse: resGiong }))).toBe(4960000);
  });
});
