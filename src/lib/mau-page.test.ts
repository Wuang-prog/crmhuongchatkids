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

describe("chữ tắt phân biệt", () => {
  it("bỏ phần tên chung ở đầu", async () => {
    const { bangChuTatPage } = await import("@/lib/mau-page");
    const m = bangChuTatPage([
      { id: 1, ten: "Hương Chất Kids" },
      { id: 2, ten: "Hương Chất - Mommy And Baby" },
    ]);
    expect(m.get(1)).toBe("KI");
    expect(m.get(2)).toBe("MA");
    expect(bangChuTatPage([{ id: 3, ten: "Hương Chất Kids" }]).get(3)).toBe("HC");
  });
});
