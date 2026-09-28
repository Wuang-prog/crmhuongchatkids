import { describe, expect, it } from "vitest";
import { bangMauPage, chuTatPage, MAU_PAGE } from "@/lib/mau-page";

describe("màu page", () => {
  it("10 page đầu khác màu nhau, theo thứ tự", () => {
    const m = bangMauPage(Array.from({ length: 10 }, (_, i) => ({ id: 100 + i })));
    expect(new Set(m.values()).size).toBe(10);
    expect(m.get(100)).toBe(MAU_PAGE[0]);
  });
  it("chữ tắt", () => {
    expect(chuTatPage("Hương Chất Kids")).toBe("HC");
    expect(chuTatPage("Mommy")).toBe("MO");
    expect(chuTatPage(null)).toBe("?");
  });
});
