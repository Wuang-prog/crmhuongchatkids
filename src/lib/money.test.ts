import { describe, it, expect } from "vitest";
import { clampDeposit, computeCod, isValidMoney } from "./money";

describe("computeCod — bất biến COD = hàng + ship − cọc", () => {
  it("không cọc, không ship → COD = tiền hàng", () => {
    expect(computeCod(100_000, 0, 0)).toBe(100_000);
  });
  it("cộng phí ship vào COD", () => {
    expect(computeCod(100_000, 30_000, 0)).toBe(130_000);
  });
  it("trừ cọc khỏi COD", () => {
    expect(computeCod(100_000, 0, 20_000)).toBe(80_000);
  });
  it("hàng + ship − cọc gộp đủ", () => {
    expect(computeCod(100_000, 30_000, 20_000)).toBe(110_000);
  });
  it("cọc vượt (hàng+ship) → COD kẹp về 0, KHÔNG âm", () => {
    expect(computeCod(100_000, 30_000, 999_999)).toBe(0);
    expect(computeCod(100_000, 0, 999_999_999)).toBe(0);
  });
  it("cọc âm coi như 0", () => {
    expect(computeCod(100_000, 0, -50_000)).toBe(100_000);
  });
});

describe("clampDeposit", () => {
  it("kẹp trần = hàng + ship", () => {
    expect(clampDeposit(200_000, 100_000, 30_000)).toBe(130_000);
  });
  it("kẹp sàn = 0", () => {
    expect(clampDeposit(-5, 100_000, 0)).toBe(0);
  });
  it("trong khoảng → giữ nguyên", () => {
    expect(clampDeposit(50_000, 100_000, 0)).toBe(50_000);
  });
});

describe("isValidMoney — số nguyên ≥ 0", () => {
  it.each([
    [100, true],
    [0, true],
    [-1, false],
    [1.5, false],
    [NaN, false],
    [Infinity, false],
  ])("isValidMoney(%s) = %s", (v, expected) => {
    expect(isValidMoney(v)).toBe(expected);
  });
});
