import { describe, expect, it } from "vitest";
import { sdtTrongChu } from "./sdt-trong-chu";

describe("sdtTrongChu", () => {
  it("bắt SĐT viết liền, cách, chấm, +84", () => {
    expect(sdtTrongChu("sđt em 0988339084 nhé")).toEqual(["988339084"]);
    expect(sdtTrongChu("0988 339 084")).toEqual(["988339084"]);
    expect(sdtTrongChu("0975.613.345")).toEqual(["975613345"]);
    expect(sdtTrongChu("+84988339084")).toEqual(["988339084"]);
  });
  it("bỏ số không phải SĐT di động", () => {
    expect(sdtTrongChu("mã đơn 897375285")).toEqual([]);
    expect(sdtTrongChu("cao 1,65m nặng 64kg")).toEqual([]);
    expect(sdtTrongChu("024 3826 1234")).toEqual([]);
    expect(sdtTrongChu("tk 19036988339084123")).toEqual([]);
  });
});
