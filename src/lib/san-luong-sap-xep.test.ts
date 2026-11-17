import { describe, expect, it } from "vitest";
import { bamCot, docSapXep, sapXepDong, SAP_XEP_MAC_DINH } from "@/lib/san-luong-sap-xep";

const dong = (maHang: string | null, ten: string, sl: number[], tang = 0) => {
  const s = [...sl, ...Array(12 - sl.length).fill(0)];
  return { maHang, ten, sl: s, tien: s.map((x) => x * 1000), tongSl: s.reduce((a, b) => a + b, 0), tongTien: s.reduce((a, b) => a + b, 0) * 1000, tang };
};
const ds = [dong("TP2", "Bột", [5, 1]), dong("TP10", "Canxi", [1, 9], 3), dong(null, "Áo", [2, 2])];
const ten = (x: { ten: string }[]) => x.map((d) => d.ten);

describe("đọc tham số sắp xếp", () => {
  it("mặc định cả năm giảm dần; tham số lạ → mặc định", () => {
    expect(docSapXep(undefined, undefined)).toEqual(SAP_XEP_MAC_DINH);
    expect(docSapXep("t13", "tang")).toEqual(SAP_XEP_MAC_DINH);
    expect(docSapXep("drop table", "giam")).toEqual(SAP_XEP_MAC_DINH);
  });
  it("cột chữ mặc định tăng, cột số mặc định giảm; chiều ghi rõ thì theo", () => {
    expect(docSapXep("ten", undefined)).toEqual({ khoa: "ten", tang: true });
    expect(docSapXep("t2", undefined)).toEqual({ khoa: "t2", tang: false });
    expect(docSapXep("t12", "tang")).toEqual({ khoa: "t12", tang: true });
  });
  it("bấm lại cùng cột thì đảo chiều", () => {
    expect(bamCot({ khoa: "nam", tang: false }, "nam")).toEqual({ khoa: "nam", tang: true });
    expect(bamCot({ khoa: "nam", tang: false }, "ma")).toEqual({ khoa: "ma", tang: true });
  });
});

describe("sắp xếp dòng", () => {
  it("theo một tháng, giảm và tăng", () => {
    expect(ten(sapXepDong(ds, { khoa: "t2", tang: false }, false))).toEqual(["Canxi", "Áo", "Bột"]);
    expect(ten(sapXepDong(ds, { khoa: "t1", tang: true }, false))).toEqual(["Canxi", "Áo", "Bột"]);
  });
  it("cả năm, quà tặng", () => {
    expect(ten(sapXepDong(ds, { khoa: "nam", tang: false }, false))).toEqual(["Canxi", "Bột", "Áo"]);
    expect(ten(sapXepDong(ds, { khoa: "qua", tang: false }, false))[0]).toBe("Canxi");
  });
  it("mã hàng so số tự nhiên (TP2 trước TP10), dòng không mã luôn cuối", () => {
    expect(ten(sapXepDong(ds, { khoa: "ma", tang: true }, false))).toEqual(["Bột", "Canxi", "Áo"]);
    expect(ten(sapXepDong(ds, { khoa: "ma", tang: false }, false))).toEqual(["Canxi", "Bột", "Áo"]);
  });
  it("tên theo tiếng Việt", () => {
    expect(ten(sapXepDong(ds, { khoa: "ten", tang: true }, false))).toEqual(["Áo", "Bột", "Canxi"]);
  });
  it("xem doanh thu thì xếp theo tiền", () => {
    expect(ten(sapXepDong(ds, { khoa: "nam", tang: true }, true))).toEqual(["Áo", "Bột", "Canxi"]);
  });
});
