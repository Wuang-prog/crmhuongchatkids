import { describe, expect, it } from "vitest";
import {
  filtersToQueryString,
  isQuickFilter,
  QUICK_FILTER_KEYS,
  statusList,
} from "@/lib/lead-filters";

describe("statusList", () => {
  it("nhận chuỗi 1 trạng thái", () => {
    expect(statusList("chot")).toEqual(["chot"]);
  });

  it("nhận chuỗi nhiều trạng thái ngăn bởi dấu phẩy (link dựng sẵn)", () => {
    expect(statusList("chot,len_don")).toEqual(["chot", "len_don"]);
  });

  it("nhận mảng khi form gửi nhiều checkbox cùng name", () => {
    expect(statusList(["chot", "len_don"])).toEqual(["chot", "len_don"]);
  });

  it("bỏ khoảng trắng thừa và giá trị rỗng", () => {
    expect(statusList(" chot , , len_don ")).toEqual(["chot", "len_don"]);
  });

  it("không có gì -> mảng rỗng", () => {
    expect(statusList(undefined)).toEqual([]);
    expect(statusList("")).toEqual([]);
  });
});

describe("isQuickFilter", () => {
  it("nhận đúng khóa có thật, chặn giá trị lạ từ URL", () => {
    for (const k of QUICK_FILTER_KEYS) expect(isQuickFilter(k)).toBe(true);
    expect(isQuickFilter("xoa_het")).toBe(false);
    expect(isQuickFilter(undefined)).toBe(false);
    expect(isQuickFilter(123)).toBe(false);
  });
});

describe("filtersToQueryString", () => {
  it("giữ TRỌN nhiều trạng thái để CSV khớp bảng đang xem", () => {
    const qs = filtersToQueryString({ status: ["chot", "len_don"], q: "090" });
    const sp = new URLSearchParams(qs);
    expect(sp.getAll("status")).toEqual(["chot", "len_don"]);
    expect(sp.get("q")).toBe("090");
  });

  it("bỏ page (trang hiện tại không thuộc bộ lọc)", () => {
    expect(filtersToQueryString({ page: "3", quick: "cho_chia" })).toBe(
      "quick=cho_chia",
    );
  });
});

describe("DATE_FIELD_LABEL — loại ngày nào cũng phải có nhãn, và hai loại ghi chú tách bạch", () => {
  it("có `ghichu_cuoi` (ghi chú gần nhất) tách khỏi `ghichu` (có hoạt động trong khoảng)", async () => {
    const { DATE_FIELD_LABEL, DATE_FIELDS } = await import("./lead-filters");
    expect(DATE_FIELD_LABEL.ghichu_cuoi).toBe("Ghi chú gần nhất");
    expect(DATE_FIELD_LABEL.ghichu).toBeDefined();
    // Hai khoá này KHÔNG phải cột của lead — không được lọt vào DATE_FIELDS, nếu không
    // Drizzle nhận một chuỗi làm cột và nổ 500.
    expect(Object.hasOwn(DATE_FIELDS, "ghichu")).toBe(false);
    expect(Object.hasOwn(DATE_FIELDS, "ghichu_cuoi")).toBe(false);
  });

  it("mọi khoá trong DATE_FIELDS đều có nhãn hiển thị", async () => {
    const { DATE_FIELD_LABEL, DATE_FIELDS } = await import("./lead-filters");
    for (const k of Object.keys(DATE_FIELDS)) {
      expect(DATE_FIELD_LABEL[k], `thiếu nhãn cho ${k}`).toBeTruthy();
    }
  });
});
