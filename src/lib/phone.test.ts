import { describe, it, expect } from "vitest";
import { normalizePhone, isValidPhone } from "./phone";

describe("normalizePhone — chuẩn hóa SĐT landing về 0xxxxxxxxx", () => {
  it.each([
    ["+84 912 345 678", "0912345678"],
    ["84912345678", "0912345678"],
    ["0912345678", "0912345678"],
    ["091.234.5678", "0912345678"],
    ["0912-345-678", "0912345678"],
    ["(091) 234 5678", "0912345678"],
  ])("normalizePhone(%s) = %s", (raw, expected) => {
    expect(normalizePhone(raw)).toBe(expected);
  });

  it("không phá SĐT bắt đầu bằng 0 sẵn", () => {
    expect(normalizePhone("0987654321")).toBe("0987654321");
  });
});

describe("isValidPhone — 8-15 chữ số (chấp nhận +)", () => {
  it.each([
    ["0912345678", true],
    ["+84912345678", true],
    ["12345678", true],
    ["1234567", false], // 7 số < 8
    ["abc", false],
    ["", false],
    ["01234567890123456", false], // 17 số > 15
  ])("isValidPhone(%s) = %s", (p, expected) => {
    expect(isValidPhone(p)).toBe(expected);
  });
});
