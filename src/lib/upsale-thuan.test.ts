import { describe, expect, it } from "vitest";
import { chenhChuaDanhDau, dongDonUpsale, laMoTaUpsale, moTaDongUpsale, tinhTienUpsale } from "@/lib/upsale-thuan";

describe("tiền upsale theo dòng đánh dấu", () => {
  it("chỉ cộng dòng upsale, trừ chiết khấu dòng", () => {
    const dong = [
      { price: 500_000, quantity: 2 },
      { upsale: true, price: 300_000, quantity: 1 },
      { upsale: true, price: 100_000, quantity: 3 },
    ];
    expect(tinhTienUpsale(dong, [50_000, 30_000, 0])).toBe(270_000 + 300_000);
  });
  it("không dòng nào upsale → 0; dòng âm không trừ ngược", () => {
    expect(tinhTienUpsale([{ price: 1, quantity: 1 }], [0])).toBe(0);
    expect(tinhTienUpsale([{ upsale: true, price: 100, quantity: 1 }], [500])).toBe(0);
  });
});

describe("ghi chú dòng trên Nhanh", () => {
  it("ghi + đọc lại", () => {
    expect(moTaDongUpsale("Hồng Chúc")).toBe("Upsale – Hồng Chúc");
    expect(laMoTaUpsale(moTaDongUpsale("Hồng Chúc"))).toBe(true);
    expect(laMoTaUpsale("upsale")).toBe(true);
    expect(laMoTaUpsale("Quà tặng")).toBe(false);
    expect(laMoTaUpsale(null)).toBe(false);
  });
});

describe("nhắc quên đánh dấu", () => {
  it("đơn cao hơn web mà chưa có dòng upsale → nhắc số chênh", () => {
    expect(chenhChuaDanhDau({ tienHangDon: 1_500_000, tienUpsale: 0, tienHangWeb: 1_000_000 })).toBe(500_000);
  });
  it("đã đánh dấu, lệch làm tròn, hoặc không phải đơn web → không nhắc", () => {
    expect(chenhChuaDanhDau({ tienHangDon: 1_500_000, tienUpsale: 500_000, tienHangWeb: 1_000_000 })).toBe(0);
    expect(chenhChuaDanhDau({ tienHangDon: 1_000_500, tienUpsale: 0, tienHangWeb: 1_000_000 })).toBe(0);
    expect(chenhChuaDanhDau({ tienHangDon: 1_500_000, tienUpsale: 0, tienHangWeb: null })).toBe(0);
  });
});


describe("dòng đơn Nhanh để đối chiếu", () => {
  const yc = { products: [{ id: 1, name: "Canxi", quantity: 2, price: 500, discount: 100 }, { id: 2, name: "D3K2", quantity: 1, price: 300, description: "Upsale – Hồng Chúc" }] };
  it("chưa có bản Nhanh → theo bản CRM gửi, cờ upsale theo ghi chú dòng", () => {
    expect(dongDonUpsale(yc, null)).toEqual([
      { id: "1", ma: null, ten: "Canxi", sl: 2, thanhTien: 900, upsale: false },
      { id: "2", ma: null, ten: "D3K2", sl: 1, thanhTien: 300, upsale: true },
    ]);
  });
  it("có bản Nhanh → theo Nhanh (totalAmount), cờ upsale lấy theo mã ở bản CRM gửi", () => {
    const nh = { products: [{ id: 2, code: "TP2", name: "D3K2", quantity: 2, price: 300, totalAmount: 550 }] };
    expect(dongDonUpsale(yc, nh)).toEqual([{ id: "2", ma: "TP2", ten: "D3K2", sl: 2, thanhTien: 550, upsale: true }]);
  });
});
