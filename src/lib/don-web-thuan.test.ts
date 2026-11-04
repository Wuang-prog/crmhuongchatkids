import { describe, expect, it } from "vitest";
import { docGhiChuDonWeb, tinhTongDonWeb, vanBanCopyDonWeb } from "@/lib/don-web-thuan";

const goc = { ma: "HCK1", ten: "A", sdt: "0900000000", diaChi: "", loai: "quick", luc: "" };

describe("copy chi tiết đơn web", () => {
  const don = { ma: "HCK9", sdt: "0981684404", tong: 225000 };
  const ctGoc = { qua: "", thanhToan: "cod", diaChi: "", phiShip: 0, giam: 0 };
  it("đủ STT, tên, SĐT, địa chỉ, đơn giá từng SP, quà, giảm, ship, tổng thu", () => {
    expect(
      vanBanCopyDonWeb({
        ...don,
        ten: "WEB2026/000044 Nguyễn anh huy",
        chiTiet: {
          sanPham: [{ ten: "Hexacare", sl: 1, gia: 195000 }, { ten: "D3K2", sl: 2, gia: 1000 }],
          qua: "Bình",
          thanhToan: "cod",
          diaChi: "Số 141 Bắc Ninh",
          phiShip: 30000,
          giam: 2000,
        },
      }),
    ).toBe(
      [
        "STT đơn: WEB2026/000044",
        "Khách hàng: Nguyễn anh huy",
        "SĐT: 0981684404",
        "Địa chỉ: Số 141 Bắc Ninh",
        "Nội dung đơn:",
        "- Hexacare × 1 | đơn giá 195.000 đ",
        "- D3K2 × 2 | đơn giá 1.000 đ",
        "- Quà: Bình",
        "Giảm giá: 2.000 đ",
        "Phí ship: 30.000 đ",
        "Tổng thu: 225.000 đ",
      ].join("\n"),
    );
  });
  it("không có phí ship → ghi Miễn phí; địa chỉ lấy từ hồ sơ khi đơn không có", () => {
    const t = vanBanCopyDonWeb({ ...don, ten: "Lan", diaChi: "Hà Nội", chiTiet: { ...ctGoc, sanPham: [{ ten: "A", sl: 1, gia: 5 }] } });
    expect(t).toContain("Phí ship: Miễn phí");
    expect(t).toContain("Địa chỉ: Hà Nội");
  });
  it("tên không có tiền tố → STT là mã HCK; chuyển khoản ghi rõ; không đọc được SP → dùng ghi chú, không khẳng định miễn ship", () => {
    const t = vanBanCopyDonWeb({ ...don, ten: "Lan", ghiChu: "🌐 ĐƠN WEB", chiTiet: { ...ctGoc, sanPham: [], thanhToan: "bank" } });
    expect(t).toContain("STT đơn: HCK9\nKhách hàng: Lan");
    expect(t).toContain("Nội dung đơn:\nĐƠN WEB");
    expect(t).toContain("(khách chọn chuyển khoản)");
    expect(t).not.toContain("Phí ship");
  });
});

describe("đọc ngược ghi chú đơn web", () => {
  it("đơn đủ: SP có dấu · trong tên, giảm theo hạng, quà, địa chỉ", () => {
    const d = docGhiChuDonWeb(
      "🌐 ĐƠN WEB HCK2610152951: Men vi sinh (Men Kids (xanh) · từ 24 tháng) × 1 (986.000đ); Vitamin D3K2 (1 lọ) × 2 (390.000đ) · Tạm tính 1.766.000đ · giảm 124.000đ (hạng Silver) mã HCK5 · ship 30.000đ · TỔNG 1.672.000đ · thanh toán: cod · quà: 5 gói nước ép Lotte (Hồng – Tăng cân) · giao: R2 swanlake, Hưng Yên",
      goc,
    );
    expect(d.sanPham).toEqual([
      { ten: "Men vi sinh (Men Kids (xanh) · từ 24 tháng)", sl: 1, gia: 986000 },
      { ten: "Vitamin D3K2 (1 lọ)", sl: 2, gia: 390000 },
    ]);
    expect(d).toMatchObject({ tamTinh: 1766000, giam: 124000, hang: "Silver", maGiam: "HCK5", phiShip: 30000, tong: 1672000, thanhToan: "cod" });
    expect(d.qua).toBe("5 gói nước ép Lotte (Hồng – Tăng cân)");
    expect(d.diaChi).toBe("R2 swanlake, Hưng Yên");
  });

  it("không giảm, không quà", () => {
    const d = docGhiChuDonWeb("🌐 ĐƠN WEB X: Canxi × 1 (2.480.000đ) · Tạm tính 2.480.000đ · ship 30.000đ · TỔNG 2.510.000đ · thanh toán: bank", goc);
    expect(d).toMatchObject({ giam: 0, phiShip: 30000, tong: 2510000, thanhToan: "bank", qua: "" });
  });

  it("khách xin gọi lại", () => {
    const d = docGhiChuDonWeb("🌐 Khách để lại SĐT trên web (mã X) — cần GỌI LẠI tư vấn · quan tâm: Canxi, D3K2.", goc);
    expect(d.loai).toBe("callback");
    expect(d.sanPham.map((x) => x.ten)).toEqual(["Canxi", "D3K2"]);
  });

  it("tính lại tổng", () => {
    expect(tinhTongDonWeb({ sanPham: [{ ten: "a", sl: 2, gia: 100 }, { ten: "b", sl: 1, gia: 50 }], giam: 30, phiShip: 20 })).toEqual({ tamTinh: 250, tong: 240 });
  });
});
