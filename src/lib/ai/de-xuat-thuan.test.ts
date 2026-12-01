import { describe, expect, it } from "vitest";
import { cheSoDai, chiaHangCho, chuoiGioVn, docGioHen, isoTuGioVn } from "@/lib/ai/de-xuat-thuan";

const N = (userId: number, dangGiu: number) => ({ userId, ten: `N${userId}`, vaiTro: "sale_page", dangGiu });

describe("chia hàng chờ", () => {
  it("cân bằng: người giữ ít nhận trước tới khi ngang tải", () => {
    const r = chiaHangCho([1, 2, 3, 4, 5, 6], [N(1, 5), N(2, 0), N(3, 2)], true);
    const theo = Object.fromEntries(r.map((p) => [p.userId, p.leadIds.length]));
    expect(theo).toEqual({ 2: 4, 3: 2 });
  });
  it("không cân bằng: chia vòng đều", () => {
    const r = chiaHangCho([1, 2, 3, 4, 5], [N(1, 9), N(2, 0)], false);
    expect(r.map((p) => p.leadIds)).toEqual([
      [1, 3, 5],
      [2, 4],
    ]);
  });
  it("không có người nhận → rỗng", () => {
    expect(chiaHangCho([1], [], true)).toEqual([]);
  });
});

describe("giờ hẹn", () => {
  const now = Date.parse("2026-12-01T03:00:00Z"); // 10:00 VN
  it("giờ trần là giờ VN", () => {
    expect(docGioHen("2026-12-02 09:00", now)?.toISOString()).toBe("2026-12-02T02:00:00.000Z");
  });
  it("chặn quá khứ, quá xa, sai định dạng", () => {
    expect(docGioHen("2026-12-01 08:00", now)).toBeNull();
    expect(docGioHen("2027-12-01 08:00", now)).toBeNull();
    expect(docGioHen("mai 9h", now)).toBeNull();
  });
  it("ô datetime-local đi về ISO và ngược lại", () => {
    expect(chuoiGioVn("2026-12-02T02:00:00.000Z")).toBe("2026-12-02T09:00");
    expect(isoTuGioVn("2026-12-02T09:00")).toBe("2026-12-02T02:00:00.000Z");
    expect(isoTuGioVn("x")).toBeNull();
  });
});

it("che số dài trong ghi chú", () => {
  expect(cheSoDai("Gọi lại 0974 585 855 nhé, đơn 2 hộp")).toBe("Gọi lại [số] nhé, đơn 2 hộp");
});
