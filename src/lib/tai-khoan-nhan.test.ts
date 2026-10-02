import { describe, expect, it } from "vitest";
import { docThanhToan, locTaiKhoanNhan } from "@/lib/tai-khoan-nhan";

describe("locTaiKhoanNhan", () => {
  it("chỉ ngân hàng/tiền mặt đang dùng, bỏ tài khoản đối soát, ngân hàng lên trước", () => {
    const ds = locTaiKhoanNhan([
      { id: 243, type: 1, name: "TK VP BANK- Do Văn Hoang", status: 1 },
      { id: 241, type: 1, name: "TK Đối soát SPK", status: 1 },
      { id: 237, type: 1, name: "TK Đối soát COD NỘI KID", status: 1 },
      { id: 300, type: 3, name: "Tiền mặt CH", status: 1 },
      { id: 238, type: 1, name: "TK HD bank Đỗ Văn Hoàng", status: 1 },
      { id: 211, type: 6, name: "Giá vốn hàng bán", status: 1 },
      { id: 239, type: 1, name: "TK cũ", status: 2 },
      { id: "x", type: 1, name: "hỏng" },
    ]);
    expect(ds.map((t) => t.id)).toEqual([238, 243, 300]);
    expect(ds[2].loai).toBe("tien_mat");
  });
  it("dữ liệu lạ không vỡ", () => {
    expect(locTaiKhoanNhan(null)).toEqual([]);
  });
});

describe("docThanhToan", () => {
  it("đọc ngược request cũ (cọc không tài khoản) và mới", () => {
    expect(docThanhToan({ depositAmount: 520000, transferAmount: 0 })).toEqual({ soTien: 520000, hinhThuc: "coc", taiKhoanId: null });
    expect(docThanhToan({ depositAmount: 0, transferAmount: 300000, transferAccountId: 238 })).toEqual({ soTien: 300000, hinhThuc: "ck", taiKhoanId: 238 });
    expect(docThanhToan(undefined)).toEqual({ soTien: 0, hinhThuc: "ck", taiKhoanId: null });
  });
});
