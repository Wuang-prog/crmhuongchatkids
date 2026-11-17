import { describe, expect, it } from "vitest";
import { dienGiaLanTruoc, giaLanTruocTuDon } from "./gia-lan-truoc-thuan";

describe("giaLanTruocTuDon", () => {
  it("lấy dòng gần nhất theo mã, ưu tiên response (CK trên 1 SP)", () => {
    const r = giaLanTruocTuDon([
      { createdAt: "2026-10-01T00:00:00Z", rawResponse: { products: [{ id: 186, price: 2480000, quantity: 1, discount: 0 }] } },
      {
        createdAt: "2026-11-17T00:00:00Z",
        rawRequest: { products: [{ id: 186, price: 2480000, quantity: 1, discount: 999 }] },
        rawResponse: { products: [{ id: 186, price: 2480000, quantity: 2, discount: 124000 }, { id: 246, price: 390000, quantity: 1, discount: 0 }] },
      },
    ]);
    expect(r["186"]).toEqual({ gia: 2480000, ckMotSp: 124000, ngay: "2026-11-17T00:00:00.000Z" });
    expect(r["246"].gia).toBe(390000);
  });

  it("request: CK là cả dòng → chia theo số lượng; bỏ quà 0đ", () => {
    const r = giaLanTruocTuDon([
      { createdAt: "2026-11-01", rawRequest: { products: [{ id: 131, price: 520000, quantity: 2, discount: 52000 }, { id: 9, price: 0, quantity: 1 }] } },
    ]);
    expect(r["131"].ckMotSp).toBe(26000);
    expect(r["9"]).toBeUndefined();
  });

  it("đơn không có dòng → rỗng", () => {
    expect(giaLanTruocTuDon([{ createdAt: "2026-11-01", rawRequest: {}, rawResponse: null }])).toEqual({});
  });
});

describe("dienGiaLanTruoc", () => {
  it("không CK → chỉ giá", () => {
    expect(dienGiaLanTruoc({ gia: 1290000, ckMotSp: 0, ngay: "" }, 2)).toEqual({ price: "1290000", ckPct: "", ckTien: "" });
  });
  it("CK tròn % → điền %", () => {
    expect(dienGiaLanTruoc({ gia: 2480000, ckMotSp: 124000, ngay: "" }, 1)).toEqual({ price: "2480000", ckPct: "5", ckTien: "" });
  });
  it("CK lẻ → tiền theo số lượng", () => {
    expect(dienGiaLanTruoc({ gia: 1317000, ckMotSp: 82783, ngay: "" }, 3)).toEqual({ price: "1317000", ckPct: "", ckTien: "248349" });
  });
});
