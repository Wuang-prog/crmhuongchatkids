import { describe, expect, it } from "vitest";
import { chuanHoaDong, tomTat, tongTien } from "./resale-products";

describe("tongTien", () => {
  it("cộng đúng số lượng × đơn giá", () => {
    expect(
      tongTien([
        { ten: "Canxi Hàn", sl: 1, gia: 2480000 },
        { ten: "VITAMIN D3K2 DROP", sl: 2, gia: 390000 },
      ]),
    ).toBe(3260000);
  });
  it("mảng rỗng = 0", () => {
    expect(tongTien([])).toBe(0);
  });
});

describe("tomTat", () => {
  it("ca thật: khách mua canxi + D3", () => {
    expect(
      tomTat([
        { ten: "Canxi Hàn", sl: 1, gia: 2480000 },
        { ten: "VITAMIN D3K2 DROP", sl: 1, gia: 390000 },
      ]),
    ).toBe("Canxi Hàn + VITAMIN D3K2 DROP");
  });
  it("số lượng >1 thì ghi kèm", () => {
    expect(tomTat([{ ten: "Canxi Hàn", sl: 3, gia: 100 }])).toBe("Canxi Hàn ×3");
  });
  it("bỏ dòng trống", () => {
    expect(tomTat([{ ten: "  ", sl: 1, gia: 1 }, { ten: "A", sl: 1, gia: 1 }])).toBe("A");
  });
});

describe("chuanHoaDong", () => {
  it("giữ dòng hợp lệ", () => {
    expect(chuanHoaDong([{ ten: "Canxi Hàn", sl: 1, gia: 2480000 }])).toEqual([
      { ten: "Canxi Hàn", sl: 1, gia: 2480000 },
    ]);
  });
  it("bỏ dòng thiếu tên / số lượng ≤ 0 / giá âm", () => {
    expect(
      chuanHoaDong([
        { ten: "", sl: 1, gia: 1 },
        { ten: "A", sl: 0, gia: 1 },
        { ten: "B", sl: 1, gia: -5 },
        { ten: "C", sl: 2, gia: 1000 },
      ]),
    ).toEqual([{ ten: "C", sl: 2, gia: 1000 }]);
  });
  it("giá 0 vẫn nhận (hàng tặng kèm)", () => {
    expect(chuanHoaDong([{ ten: "Quà tặng", sl: 1, gia: 0 }])).toEqual([
      { ten: "Quà tặng", sl: 1, gia: 0 },
    ]);
  });
  it("không phải mảng, hoặc không còn dòng nào dùng được → null", () => {
    expect(chuanHoaDong(null)).toBeNull();
    expect(chuanHoaDong("abc")).toBeNull();
    expect(chuanHoaDong([{ ten: "", sl: 1, gia: 1 }])).toBeNull();
  });
  it("chặn số dòng để client không nhồi nghìn dòng", () => {
    const nhieu = Array.from({ length: 50 }, (_, i) => ({ ten: `SP${i}`, sl: 1, gia: 1 }));
    expect(chuanHoaDong(nhieu)!.length).toBe(20);
  });
});
