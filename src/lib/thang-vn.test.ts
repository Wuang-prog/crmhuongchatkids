import { describe, expect, it } from "vitest";
import { cuoiThangVn, dauThangVn } from "./thang-vn";

describe("khoảng tháng theo giờ VN", () => {
  it("CUỐI tháng phải SAU đầu tháng — lỗi đã dính 11/08/2026", () => {
    // Bản sai tính cuối tháng bằng getUTCMonth()+1 và ra mốc TRƯỚC cả đầu tháng,
    // nên mọi tháng đều lọc ra rỗng.
    for (const t of ["2026-01", "2026-08", "2026-12", "2025-06"]) {
      const d = dauThangVn(t)!;
      const c = cuoiThangVn(t)!;
      expect(c.getTime()).toBeGreaterThan(d.getTime());
    }
  });

  it("đầu tháng 08/2026 = 31/07 17:00Z (00:00 giờ VN ngày 01/08)", () => {
    expect(dauThangVn("2026-08")!.toISOString()).toBe("2026-07-31T17:00:00.000Z");
  });

  it("cuối tháng 08/2026 = 31/08 16:59:59.999Z (23:59:59.999 giờ VN)", () => {
    expect(cuoiThangVn("2026-08")!.toISOString()).toBe("2026-08-31T16:59:59.999Z");
  });

  it("bắc cầu sang năm mới: tháng 12 → mốc cuối nằm trong 31/12", () => {
    expect(cuoiThangVn("2026-12")!.toISOString()).toBe("2026-12-31T16:59:59.999Z");
  });

  it("độ dài đúng số ngày của tháng (kể cả tháng 2 năm nhuận)", () => {
    const ngay = (t: string) =>
      Math.round((cuoiThangVn(t)!.getTime() + 1 - dauThangVn(t)!.getTime()) / 86_400_000);
    expect(ngay("2026-02")).toBe(28);
    expect(ngay("2024-02")).toBe(29);
    expect(ngay("2026-04")).toBe(30);
    expect(ngay("2026-07")).toBe(31);
  });

  it("chuỗi sai định dạng → null, không ném lỗi", () => {
    for (const x of ["", "2026", "2026-13", "2026-00", "abc", "2026-8"]) {
      expect(dauThangVn(x)).toBeNull();
      expect(cuoiThangVn(x)).toBeNull();
    }
  });
});
