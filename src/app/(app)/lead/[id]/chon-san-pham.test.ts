import { describe, expect, it } from "vitest";
import { locTheoTen } from "./chon-san-pham";

const ds = [
  { nhanhId: 1, code: "TPCN00025", name: "Canxi Hàn" },
  { nhanhId: 2, code: "HOPBCCX", name: "bột canh canxi (hộp)" },
  { nhanhId: 3, code: "BKVR", name: "bột khử vàng răng" },
  { nhanhId: 4, code: "D3K2", name: "VITAMIN D3K2 DROP" },
];

describe("tìm sản phẩm theo tên", () => {
  it("không dấu, tên bắt đầu bằng chữ gõ lên trước", () => {
    expect(locTheoTen(ds, "canxi").map((x) => x.nhanhId)).toEqual([1, 2]);
    expect(locTheoTen(ds, "bot").map((x) => x.nhanhId)).toEqual([2, 3]);
    expect(locTheoTen(ds, "d3k2").map((x) => x.nhanhId)).toEqual([4]);
  });
  it("vẫn khớp theo mã; không gõ gì thì xếp theo tên", () => {
    expect(locTheoTen(ds, "tpcn").map((x) => x.nhanhId)).toEqual([1]);
    expect(locTheoTen(ds, "").map((x) => x.name)[0]).toBe("bột canh canxi (hộp)");
  });
});
