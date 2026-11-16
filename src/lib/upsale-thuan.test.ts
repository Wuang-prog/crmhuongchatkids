import { describe, expect, it } from "vitest";
import { chenhChuaDanhDau, laMoTaUpsale, moTaDongUpsale, tinhTienUpsale } from "@/lib/upsale-thuan";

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
