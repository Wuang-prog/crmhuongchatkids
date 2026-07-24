import { describe, it, expect } from "vitest";
import { leadCategory } from "./lead-category";

describe("leadCategory — phân loại tiến độ tư vấn (mục 19)", () => {
  it("chưa bấm gọi lần nào → chưa gọi", () => {
    expect(leadCategory("moi", { callCount: 0, lastNote: null })).toBe("chua-goi");
    expect(leadCategory("moi", null)).toBe("chua-goi");
  });
  it("đã gọi nhưng CHƯA ghi chú → chưa tư vấn", () => {
    expect(leadCategory("dang_goi", { callCount: 2, lastNote: null })).toBe(
      "chua-tv",
    );
    // ghi chú rỗng/khoảng trắng cũng coi như chưa tư vấn
    expect(leadCategory("dang_goi", { callCount: 1, lastNote: "   " })).toBe(
      "chua-tv",
    );
  });
  it("có ghi chú tư vấn → đã tư vấn (kể cả chưa bấm nút gọi)", () => {
    expect(leadCategory("hen_lai", { callCount: 3, lastNote: "khách hẹn chiều" })).toBe(
      "da-tu-van",
    );
    expect(leadCategory("moi", { callCount: 0, lastNote: "nhắn zalo rồi" })).toBe(
      "da-tu-van",
    );
  });
  it("đã chốt/lên đơn LUÔN thắng mọi nhóm khác", () => {
    expect(leadCategory("chot", { callCount: 0, lastNote: null })).toBe("da-chot");
    expect(leadCategory("len_don", { callCount: 5, lastNote: "abc" })).toBe(
      "da-chot",
    );
  });
  it("mỗi lead rơi đúng 1 nhóm (không chồng lấn)", () => {
    const cases = [
      ["moi", { callCount: 0, lastNote: null }],
      ["dang_goi", { callCount: 1, lastNote: null }],
      ["hen_lai", { callCount: 1, lastNote: "x" }],
      ["chot", { callCount: 1, lastNote: "x" }],
    ] as const;
    const got = cases.map(([s, it]) => leadCategory(s, it));
    expect(new Set(got).size).toBe(4);
  });
});
