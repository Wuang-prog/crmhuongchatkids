import { describe, expect, it } from "vitest";
import { docGiaVon, docTonKho, mucTon, nhanPhieu, soNgayDuBan } from "@/lib/kho-thuan";

const raw = {
  prices: { avgCost: 21000, import: 0 },
  inventory: {
    remain: 512,
    available: -3233,
    depots: [{ id: 216221, remain: 512, shipping: 4, holding: 2, damaged: 1, transfering: 0, available: 505 }],
  },
};

describe("tồn kho", () => {
  it("lấy số cấp kho, không lấy available tổng âm", () => {
    expect(docTonKho(raw, 216221)).toEqual({ ton: 512, dangGiao: 4, tamGiu: 2, loi: 1, dangChuyen: 0, coTheBan: 505 });
  });
  it("kho không có trong danh sách → số tổng", () => {
    expect(docTonKho(raw, 999).ton).toBe(512);
    expect(docTonKho(null, 1)).toEqual({ ton: 0, dangGiao: 0, tamGiu: 0, loi: 0, dangChuyen: 0, coTheBan: 0 });
  });
  it("giá vốn", () => {
    expect(docGiaVon(raw)).toBe(21000);
    expect(docGiaVon({ prices: { avgCost: 0, import: 9000 } })).toBe(9000);
  });
  it("mức tồn", () => {
    expect(mucTon({ ton: 0, coTheBan: 0 })).toBe("het");
    expect(mucTon({ ton: 5, coTheBan: 3 })).toBe("sap_het");
    expect(mucTon({ ton: 50, coTheBan: 40 })).toBe("con");
    expect(mucTon({ ton: 2, coTheBan: -1 })).toBe("am");
  });
  it("số ngày đủ bán", () => {
    expect(soNgayDuBan(60, 30)).toBe(60);
    expect(soNgayDuBan(10, 0)).toBeNull();
  });
  it("nhãn phiếu", () => {
    expect(nhanPhieu(1, 5)).toBe("Nhập · Nhà cung cấp");
    expect(nhanPhieu(2, 9)).toBe("Xuất · kiểu 9");
    expect(nhanPhieu(1, 2)).toBe("Nhập hàng trả · Bán lẻ");
  });
});
