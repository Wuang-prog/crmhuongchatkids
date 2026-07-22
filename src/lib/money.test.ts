import { describe, it, expect } from "vitest";
import { clampDeposit, computeCod, isValidMoney, sumOrderLines } from "./money";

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

describe("sumOrderLines — khách mua NHIỀU sản phẩm", () => {
  it("1 dòng như cũ", () => {
    expect(sumOrderLines([{ quantity: 1, price: 390_000 }])).toBe(390_000);
  });
  it("combo 2 mã cộng đúng, KHÔNG lệch làm tròn", () => {
    expect(
      sumOrderLines([
        { quantity: 1, price: 2_480_000 },
        { quantity: 1, price: 2_480_000 },
      ]),
    ).toBe(4_960_000);
  });
  it("nhân số lượng", () => {
    expect(
      sumOrderLines([
        { quantity: 3, price: 100_000 },
        { quantity: 2, price: 50_000 },
      ]),
    ).toBe(400_000);
  });
  it("tổng vào computeCod → COD combo = tổng + ship − cọc", () => {
    const goods = sumOrderLines([
      { quantity: 2, price: 200_000 },
      { quantity: 1, price: 600_000 },
    ]) as number;
    expect(goods).toBe(1_000_000);
    expect(computeCod(goods, 30_000, 100_000)).toBe(930_000);
  });
  it("rỗng / số lượng < 1 / giá lỗi → invalid", () => {
    expect(sumOrderLines([])).toBe("invalid");
    expect(sumOrderLines([{ quantity: 0, price: 100_000 }])).toBe("invalid");
    expect(sumOrderLines([{ quantity: 1, price: -5 }])).toBe("invalid");
    expect(sumOrderLines([{ quantity: 1, price: 1.5 }])).toBe("invalid");
  });
  it("tổng vượt trần 2 tỷ → invalid", () => {
    expect(sumOrderLines([{ quantity: 3, price: 1_000_000_000 }])).toBe("invalid");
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
