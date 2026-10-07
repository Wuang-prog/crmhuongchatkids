import { describe, expect, it } from "vitest";
import { dinhDangGo, goTuIso, isoTuGo } from "@/lib/ngay-go";

describe("gõ ngày dd/mm/yyyy", () => {
  it("tự chèn dấu /", () => {
    expect(dinhDangGo("0")).toBe("0");
    expect(dinhDangGo("251")).toBe("25/1");
    expect(dinhDangGo("25092026")).toBe("25/09/2026");
    expect(dinhDangGo("25/09/20261")).toBe("25/09/2026");
  });

  it("ngày trước tháng — không đảo (lỗi 07/10/2026)", () => {
    expect(isoTuGo("01/10/2026")).toBe("2026-10-01");
    expect(isoTuGo("25/09/2026")).toBe("2026-09-25");
    expect(isoTuGo("5/9/2026")).toBe("2026-09-05");
  });

  it("sai / chưa đủ → null", () => {
    expect(isoTuGo("31/09/2026")).toBeNull();
    expect(isoTuGo("29/02/2026")).toBeNull();
    expect(isoTuGo("29/02/2028")).toBe("2028-02-29");
    expect(isoTuGo("25/13/2026")).toBeNull();
    expect(isoTuGo("25/09/20")).toBeNull();
    expect(isoTuGo("")).toBeNull();
  });

  it("iso → hiển thị", () => {
    expect(goTuIso("2026-10-01")).toBe("01/10/2026");
    expect(goTuIso("")).toBe("");
  });
});
