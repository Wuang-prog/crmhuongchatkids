import { describe, expect, it } from "vitest";
import { gomNhomNguon, nhomCuaNguon } from "@/lib/nhom-nguon-don";

const d = (nguon: string, doanhThu: number, soDon = 1, doanhThuTruoc = 0) => ({ nguon, doanhThu, soDon, doanhThuTruoc });

describe("gom nguồn đơn theo đội", () => {
  it("đúng nhóm với mọi tên nguồn Nhanh đang có", () => {
    expect(nhomCuaNguon("Web")).toBe("web");
    expect(nhomCuaNguon("TLsale")).toBe("resale");
    expect(nhomCuaNguon("CSKH")).toBe("cskh");
    expect(nhomCuaNguon("CSKH FB")).toBe("cskh");
    for (const t of ["KT ads mới", "KT ads cũ", "KT mess mới", "KT mess cũ", "KM ads mới", "KM ads cũ", "KM mess mới", "KM mess cũ"]) {
      expect(nhomCuaNguon(t)).toBe("sale_page");
    }
    expect(nhomCuaNguon("Shopee")).toBe("shopee");
    for (const t of ["Khách lẻ", "KID đơn đổi", "KOL", "COS", "Facebook HC", "Chưa chọn nguồn", "Khác"]) {
      expect(nhomCuaNguon(t)).toBe("khac");
    }
  });
  it("tổng các dòng = tổng mọi nguồn + Shopee; không rơi đơn nào", () => {
    const r = gomNhomNguon(
      [d("Web", 10), d("TLsale", 20), d("CSKH", 30), d("KT ads mới", 40), d("KM mess cũ", 5), d("KOL", 7)],
      { soDon: 3, doanhThu: 100, doanhThuTruoc: 50 },
    );
    expect(r.tong).toBe(212);
    expect(r.tongDon).toBe(9);
    expect(r.tongTruoc).toBe(50);
    expect(r.dong.map((x) => [x.nhom, x.doanhThu])).toEqual([
      ["web", 10],
      ["resale", 20],
      ["cskh", 30],
      ["sale_page", 45],
      ["shopee", 100],
      ["khac", 7],
    ]);
    expect(r.dong.find((x) => x.nhom === "khac")?.gom).toEqual(["KOL"]);
  });
  it("job không bán sàn, không có Khác → chỉ 4 nhóm chính, nhóm 0 đồng vẫn hiện", () => {
    expect(gomNhomNguon([d("Web", 10)], null).dong.map((x) => x.nhom)).toEqual(["web", "resale", "cskh", "sale_page"]);
  });
});
