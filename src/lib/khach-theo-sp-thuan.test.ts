import { describe, expect, it } from "vitest";
import { boDau, chuoiBoLoc, docBoLoc, khopSanPham } from "@/lib/khach-theo-sp-thuan";

describe("khách theo sản phẩm — thuần", () => {
  it("khớp tên không dấu, mọi từ, cả mã", () => {
    const sp = { ten: "Gói nước ép Lotte Ăn ngon ( hồng)", ma: "TP00017.G" };
    expect(boDau("Men Sysy XANH")).toBe("men sysy xanh");
    expect(khopSanPham(sp, "lotte hong")).toBe(true);
    expect(khopSanPham(sp, "hồng lotte")).toBe(true);
    expect(khopSanPham(sp, "tp00017")).toBe(true);
    expect(khopSanPham(sp, "lotte xanh")).toBe(false);
    expect(khopSanPham(sp, "  ")).toBe(false);
  });

  it("đọc bộ lọc: chỉ nhận giá trị hợp lệ, bỏ mã 'chưa mua' trùng mã đã chọn", () => {
    const b = docBoLoc({ sp: "12,13,abc,12", tru: "13,99", ky: "90", lau: "7", tt: "ca", xep: "lau" });
    expect(b).toEqual({ sp: [12, 13], tru: [99], ky: 90, lau: null, dangXuLy: true, xep: "lau" });
    expect(docBoLoc({})).toEqual({ sp: [], tru: [], ky: null, lau: null, dangXuLy: false, xep: "gan" });
  });

  it("ra URL gọn, ghi đè / xoá tham số", () => {
    const b = docBoLoc({ sp: "5", lau: "60" });
    expect(chuoiBoLoc(b)).toBe("sp=5&lau=60");
    expect(chuoiBoLoc(b, { lau: "", n: "100" })).toBe("sp=5&n=100");
  });
});
