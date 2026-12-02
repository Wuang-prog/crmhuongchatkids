import { describe, expect, it } from "vitest";
import { docThamSoChia, linkChia } from "@/lib/khach-duoc-chia-thuan";

describe("khách được chia — tham số", () => {
  it("mặc định + chặn giá trị lạ", () => {
    expect(docThamSoChia({})).toEqual({ q: "", loc: "", xep: "moi", thang: "", trang: 1, nv: "" });
    expect(docThamSoChia({ loc: "x", xep: "y", thang: "2026-13", trang: "-3", nv: "abc" })).toMatchObject({
      loc: "",
      xep: "moi",
      thang: "",
      trang: 1,
      nv: "",
    });
  });
  it("đổi lọc về trang 1, giữ phần còn lại", () => {
    const ts = docThamSoChia({ q: "lan", loc: "lau", trang: "4", nv: "12" });
    expect(linkChia(ts, { xep: "mua" })).toBe("/khach-duoc-chia?q=lan&loc=lau&xep=mua&nv=12");
    expect(linkChia(ts, { trang: 5 })).toBe("/khach-duoc-chia?q=lan&loc=lau&nv=12&trang=5");
  });
});
