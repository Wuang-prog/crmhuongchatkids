import { describe, expect, it } from "vitest";
import { canTinhLai, coChucDanh, thangTruoc, xepChucDanh } from "./chuc-danh-thuan";

describe("xepChucDanh", () => {
  it("đúng ngưỡng của chủ", () => {
    expect(xepChucDanh(0)).toBe("NS");
    expect(xepChucDanh(99_999_999)).toBe("NS");
    expect(xepChucDanh(100_000_000)).toBe("PS");
    expect(xepChucDanh(299_999_999)).toBe("PS");
    expect(xepChucDanh(300_000_000)).toBe("LS");
    expect(xepChucDanh(1_200_000_000)).toBe("LS");
  });
});

describe("tháng", () => {
  it("tháng trước, qua năm", () => {
    expect(thangTruoc("2026-11")).toBe("2026-10");
    expect(thangTruoc("2027-01")).toBe("2026-12");
  });
  it("áp dụng từ tháng 11/2026", () => {
    expect(coChucDanh("2026-10")).toBe(false);
    expect(coChucDanh("2026-11")).toBe(true);
  });
});

describe("canTinhLai", () => {
  const now = Date.parse("2026-12-03T10:00:00Z");
  it("chưa tính → tính", () => expect(canTinhLai(20, null, now)).toBe(true));
  it("đầu tháng, quá 6 giờ → tính lại", () => expect(canTinhLai(3, new Date(now - 7 * 3_600_000), now)).toBe(true));
  it("đầu tháng, mới tính → thôi", () => expect(canTinhLai(3, new Date(now - 3_600_000), now)).toBe(false));
  it("sau ngày 5 → giữ cố định", () => expect(canTinhLai(6, new Date(now - 72 * 3_600_000), now)).toBe(false));
});

