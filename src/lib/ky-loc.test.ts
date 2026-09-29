import { describe, expect, it } from "vitest";
import { docKy, homNayVn, mucTieuCuaKy, soNgayTrongThang, thangCuaKy } from "@/lib/ky-loc";

const NOW = Date.parse("2026-09-30T20:00:00Z"); // 01/10/2026 03:00 giờ VN

describe("docKy — ngày / tháng / năm giờ VN", () => {
  it("mặc định tháng hiện tại theo giờ VN (không phải UTC)", () => {
    expect(homNayVn(NOW)).toBe("2026-10-01");
    const k = docKy(undefined, undefined, NOW);
    expect(k.kieu).toBe("thang");
    expect(k.giaTri).toBe("2026-10");
  });
  it("ngày: 00:00 → 23:59:59.999 giờ VN", () => {
    const k = docKy("ngay", "2026-09-15", NOW);
    expect(k.from.toISOString()).toBe("2026-09-14T17:00:00.000Z");
    expect(k.to.toISOString()).toBe("2026-09-15T16:59:59.999Z");
  });
  it("tháng 12 sang năm sau đúng", () => {
    const k = docKy("thang", "2026-12", NOW);
    expect(k.to.toISOString()).toBe("2026-12-31T16:59:59.999Z");
  });
  it("năm", () => {
    const k = docKy("nam", "2026", NOW);
    expect(k.from.toISOString()).toBe("2025-12-31T17:00:00.000Z");
    expect(k.to.toISOString()).toBe("2026-12-31T16:59:59.999Z");
  });
  it("giá trị hỏng → về kỳ hiện tại, không ném lỗi", () => {
    expect(docKy("ngay", "2026-13-01", NOW).giaTri).toBe("2026-10-01");
    expect(docKy("nam", "abc", NOW).giaTri).toBe("2026");
    expect(docKy("xyz", "2026-09", NOW).kieu).toBe("thang");
  });
});

describe("mục tiêu của kỳ quy từ mục tiêu tháng", () => {
  const mt = new Map([
    ["2026-09", 300_000_000],
    ["2026-10", 310_000_000],
  ]);
  it("tháng = nguyên mục tiêu; chưa đặt = null", () => {
    expect(mucTieuCuaKy(docKy("thang", "2026-09", NOW), mt)).toBe(300_000_000);
    expect(mucTieuCuaKy(docKy("thang", "2026-08", NOW), mt)).toBeNull();
  });
  it("ngày = mục tiêu tháng / số ngày của tháng", () => {
    expect(soNgayTrongThang("2026-09")).toBe(30);
    expect(mucTieuCuaKy(docKy("ngay", "2026-09-10", NOW), mt)).toBe(10_000_000);
    expect(mucTieuCuaKy(docKy("ngay", "2026-10-10", NOW), mt)).toBe(10_000_000);
  });
  it("năm = cộng các tháng đã đặt", () => {
    expect(thangCuaKy(docKy("nam", "2026", NOW))).toHaveLength(12);
    expect(mucTieuCuaKy(docKy("nam", "2026", NOW), mt)).toBe(610_000_000);
  });
});
