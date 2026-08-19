import { describe, it, expect } from "vitest";
import {
  formatMoney,
  formatMoneyCompact,
  resolvePeriod,
  vnMonthStart,
  vnMonthStartAgo,
  vnDateString,
  presetToVnRange,
} from "./format";

describe("formatMoney", () => {
  it("null/undefined → dấu gạch", () => {
    expect(formatMoney(null)).toBe("—");
    expect(formatMoney(undefined)).toBe("—");
  });
  it("nhóm nghìn kiểu VN + ký hiệu ₫", () => {
    const s = formatMoney(1_000_000);
    expect(s).toContain("1.000.000");
    expect(s).toContain("₫");
  });
  it("0 ₫ hiển thị được (không thành gạch)", () => {
    expect(formatMoney(0)).toContain("0");
  });
});

describe("formatMoneyCompact", () => {
  it.each([
    [null, "—"],
    [999, "999"],
    [1_200, "1k"],
    [12_000, "12k"],
    [1_500_000, "1,5 tr"],
    [2_000_000, "2 tr"],
    [1_000_000_000, "1 tỷ"],
    [2_500_000_000, "2,5 tỷ"],
    // Doanh số 12 tháng thật trên prod 05/08/2026 — thẻ KPI từng cắt cụt thành
    // "6.956.284.42" trên điện thoại.
    [6_956_284_426, "6,96 tỷ"],
    [100_000_000_000, "100 tỷ"],
    [-2_500_000_000, "-2,5 tỷ"],
  ] as const)("formatMoneyCompact(%s) = %s", (v, expected) => {
    expect(formatMoneyCompact(v)).toBe(expected);
  });

  it("dùng dấu PHẨY thập phân kiểu VN, không dùng chấm", () => {
    expect(formatMoneyCompact(6_956_284_426)).not.toContain(".");
  });
});

describe("resolvePeriod", () => {
  it("preset today/tuần/tháng trả đúng key + from ≤ to", () => {
    const today = resolvePeriod("today");
    expect(today.key).toBe("today");
    expect(today.from.getTime()).toBeLessThanOrEqual(today.to.getTime());

    expect(resolvePeriod("week").key).toBe("week");
    expect(resolvePeriod(undefined).key).toBe("month");
    expect(resolvePeriod("linh-tinh").key).toBe("month"); // default an toàn
  });

  it("custom: chuỗi trần được hiểu theo giờ VN (+07:00)", () => {
    const { from, to } = resolvePeriod("custom", "2026-01-01", "2026-01-31");
    // 2026-01-01 00:00 giờ VN = 2025-12-31 17:00 UTC
    expect(from.toISOString()).toBe("2025-12-31T17:00:00.000Z");
    // 2026-01-31 23:59:59.999 giờ VN = 2026-01-31 16:59:59.999 UTC
    expect(to.toISOString()).toBe("2026-01-31T16:59:59.999Z");
    expect(from.getTime()).toBeLessThan(to.getTime());
  });
});

describe("vnMonthStartAgo — lùi tháng theo lịch VN", () => {
  it("n=0 trùng vnMonthStart", () => {
    expect(vnMonthStartAgo(0).getTime()).toBe(vnMonthStart().getTime());
  });
  it("n=1 sớm hơn tháng hiện tại", () => {
    expect(vnMonthStartAgo(1).getTime()).toBeLessThan(vnMonthStart().getTime());
  });
  it("n=12 = đúng 1 năm trước (cùng tháng, năm − 1, ngày 01)", () => {
    const cur = vnDateString(vnMonthStart()); // "YYYY-MM-01"
    const ago = vnDateString(vnMonthStartAgo(12));
    const [cy, cm] = cur.split("-");
    const [ay, am, ad] = ago.split("-");
    expect(Number(ay)).toBe(Number(cy) - 1);
    expect(am).toBe(cm);
    expect(ad).toBe("01");
  });
});

describe("presetToVnRange (đồng bộ khung Meta ↔ lead CRM)", () => {
  it("today: from = to = hôm nay", () => {
    const today = vnDateString();
    expect(presetToVnRange("today")).toEqual({ from: today, to: today });
  });
  it("last_7d: kết thúc hôm nay, from sớm hơn", () => {
    const r = presetToVnRange("last_7d")!;
    expect(r.to).toBe(vnDateString());
    expect(r.from < r.to).toBe(true);
  });
  it("this_month: bắt đầu ngày 01", () => {
    expect(presetToVnRange("this_month")!.from.endsWith("-01")).toBe(true);
  });
  it("last_month: from ngày 01, from < to", () => {
    const r = presetToVnRange("last_month")!;
    expect(r.from.endsWith("-01")).toBe(true);
    expect(r.from < r.to).toBe(true);
  });
  it("maximum/không rõ → null", () => {
    expect(presetToVnRange("maximum")).toBeNull();
    expect(presetToVnRange("gibberish")).toBeNull();
  });
});
