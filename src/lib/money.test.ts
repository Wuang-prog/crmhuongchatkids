import { describe, it, expect } from "vitest";
import {
  clampDeposit,
  computeCod,
  isAboveMoneyFloor,
  isValidMoney,
  MAX_MONEY_VND,
  MIN_MONEY_VND,
  sumOrderLines,
} from "./money";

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

/**
 * SÀN GIÁ TRỊ ĐƠN — audit 04/08/2026: 330 lead có real_value < 50.000₫ (thấp nhất 10₫)
 * và MỘT lead đã bắn Purchase 780₫ thật lên Meta, không rút lại được. Sàn là lưới chặn
 * gõ thiếu số 0, đối xứng với trần 2 tỷ (chặn gõ thừa số 0).
 */
describe("isAboveMoneyFloor — sàn 50.000₫", () => {
  it("sàn đúng 50.000₫ và nằm dưới trần", () => {
    expect(MIN_MONEY_VND).toBe(50_000);
    expect(MIN_MONEY_VND).toBeLessThan(MAX_MONEY_VND);
  });

  it.each([
    [780, false], // giá trị đã lỡ bắn lên Meta trong thực tế
    [10, false], // real_value nhỏ nhất tìm thấy trong DB thật
    [0, false],
    [49_999, false],
    [50_000, true], // đúng sàn thì QUA
    [550_000, true], // đơn thật điển hình
    [NaN, false],
    [Infinity, false],
  ])("isAboveMoneyFloor(%s) = %s", (v, expected) => {
    expect(isAboveMoneyFloor(v)).toBe(expected);
  });

  it("gõ thiếu 3 số 0 bị chặn, gõ đủ thì qua", () => {
    expect(isAboveMoneyFloor(550)).toBe(false);
    expect(isAboveMoneyFloor(550_000)).toBe(true);
  });
});
