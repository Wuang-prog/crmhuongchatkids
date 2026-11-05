import { describe, expect, it } from "vitest";
import { docKetQuaDayNhanh, laPhieuTuCrm, loiNgayKho, lucGhiPhieu, moTaPhieuNhanh, tinhDongPhieu } from "@/lib/kho-nhap-dau-thuan";

describe("đẩy phiếu sang Nhanh", () => {
  it("mô tả có dấu CRM ở đầu, phiếu nhận ra được; phiếu làm tay trên Nhanh không bị nhận nhầm", () => {
    const t = moTaPhieuNhanh({ soPhieu: "NK00012", ngay: "2026-11-01", ncc: "Công ty A", dienGiai: "Mua hàng" });
    expect(t).toBe("[CRM:NK00012] · ngày hạch toán 01/11/2026 · NCC Công ty A · Mua hàng");
    expect(laPhieuTuCrm(t)).toBe(true);
    expect(moTaPhieuNhanh({ soPhieu: "NK00012", ngay: "2026-11-01", dienGiai: "x".repeat(400) }).length).toBe(250);
    expect(laPhieuTuCrm(moTaPhieuNhanh({ soPhieu: "NK00012", ngay: "2026-11-01", dienGiai: "x".repeat(400) }))).toBe(true);
    expect(laPhieuTuCrm("đã nhận 50 gói từ NK00012")).toBe(false);
    expect(laPhieuTuCrm(null)).toBe(false);
  });
  it("chỉ từ chối khi Nhanh trả lời rõ; không phản hồi thì chưa rõ, không được đẩy lại", () => {
    expect(docKetQuaDayNhanh({ code: 1, data: { id: 5, totalAmount: 10 } })).toEqual({ loai: "ok", billId: 5 });
    expect(docKetQuaDayNhanh({ code: 1, data: {} })).toEqual({ loai: "chua_ro" });
    expect(docKetQuaDayNhanh(null)).toEqual({ loai: "chua_ro" });
    expect(docKetQuaDayNhanh("<html>")).toEqual({ loai: "chua_ro" });
    expect(docKetQuaDayNhanh({ code: 0, messages: "Sai kho" })).toEqual({ loai: "tu_choi", loi: "Nhanh từ chối: Sai kho" });
    expect(docKetQuaDayNhanh({ code: 0, errorCode: "ERR_403" }).loai).toBe("tu_choi");
  });
});

describe("tồn đầu + phiếu nhập", () => {
  it("tính dòng phiếu: thành tiền, chiết khấu, giá trị nhập", () => {
    expect(tinhDongPhieu(10, 195000, 10)).toEqual({ thanhTien: 1950000, tienCk: 195000, giaTri: 1755000 });
    expect(tinhDongPhieu(3, 1000, 0)).toEqual({ thanhTien: 3000, tienCk: 0, giaTri: 3000 });
    expect(tinhDongPhieu(3, 1000, 150).giaTri).toBe(0);
    expect(tinhDongPhieu(-3, 1000, 0).thanhTien).toBe(0);
  });
  it("ngày: chọn được ngày trước, không tương lai, không trước mốc", () => {
    expect(loiNgayKho("2026-11-01", "2026-10-19", "2026-11-05")).toBeNull();
    expect(loiNgayKho("2026-10-19", "2026-10-19", "2026-11-05")).toBeNull();
    expect(loiNgayKho("2026-11-06", "2026-10-19", "2026-11-05")).toContain("tương lai");
    expect(loiNgayKho("2026-10-18", "2026-10-19", "2026-11-05")).toContain("19/10/2026");
    expect(loiNgayKho("x", "2026-10-19", "2026-11-05")).toContain("không hợp lệ");
  });
  it("phiếu ghi về ngày đã chọn, không sớm hơn mốc", () => {
    const moc = "2026-10-19T06:00:52.000Z";
    const bayGio = new Date("2026-11-05T03:00:00Z");
    expect(lucGhiPhieu("2026-11-05", "2026-11-05", moc, bayGio)).toBe(bayGio);
    expect(lucGhiPhieu("2026-11-01", "2026-11-05", moc, bayGio).toISOString()).toBe("2026-11-01T05:00:00.000Z");
    expect(lucGhiPhieu("2026-10-19", "2026-11-05", "2026-10-19T08:00:00.000Z", bayGio).toISOString()).toBe("2026-10-19T08:00:00.000Z");
  });
});
