import { describe, expect, it } from "vitest";
import { dongMucTieuThongBao, keHoachMau, tinhBamMucTieu, trangThaiMucTieu, type DonBay } from "./simi-muc-tieu-thuan";

const DB: DonBay = {
  choLenDon: 4,
  khachDangCho: 2,
  inboxTiemNang: 10,
  donWebCho: 3,
  hangCho: 50,
  viecChamHomNay: 20,
  viecQuaHan: 100,
  khachLauChuaMua: 30,
  khachSapLenHang: 5,
  khoSapHet: 1,
};

describe("tinhBamMucTieu", () => {
  // Tháng 12 có 31 ngày; hôm nay 11/12 → đã qua trọn 10 ngày, còn 21 ngày (tính cả hôm nay).
  const b = tinhBamMucTieu({
    homNay: "2026-12-11",
    mucTieuThang: 3_100_000_000,
    nhomThang: [
      { nhom: "sale_page", ten: "Sale Page", daDat: 400_000_000 },
      { nhom: "resale", ten: "Resale", daDat: 300_000_000 },
      { nhom: "web", ten: "Website", daDat: 100_000_000 },
    ],
    nhom3Thang: [
      { nhom: "sale_page", doanhThu: 500 },
      { nhom: "resale", doanhThu: 300 },
      { nhom: "web", doanhThu: 200 },
    ],
    homQua: 50_000_000,
    mucTieuNam: { "2026-11": 2_000_000_000, "2026-12": 3_100_000_000, "2025-12": 9 },
    daDatNam: 2_500_000_000,
    donBay: DB,
  });

  it("tháng: ngày, nhịp, dự kiến, chỉ tiêu hôm nay", () => {
    expect(b.ngayDaQua).toBe(10);
    expect(b.ngayConLai).toBe(21);
    expect(b.daDat).toBe(800_000_000);
    expect(b.nhipThucTe).toBe(80_000_000);
    expect(b.duKienCuoiThang).toBe(800_000_000 + 80_000_000 * 21);
    expect(b.canHomNay).toBe(Math.round(2_300_000_000 / 21));
    expect(b.binhQuanNgay).toBe(100_000_000);
    expect(b.phanTramHomQua).toBe(50);
    expect(b.trangThai).toBe("nguy");
  });

  it("bộ phận: chia theo tỉ trọng 3 tháng", () => {
    const sp = b.boPhan.find((x) => x.nhom === "sale_page")!;
    expect(sp.chiTieu).toBe(1_550_000_000);
    expect(sp.canMoiNgay).toBe(Math.round((1_550_000_000 - 400_000_000) / 21));
    expect(b.boPhan.map((x) => x.nhom)).toEqual(["sale_page", "resale", "web"]);
  });

  it("năm: chỉ cộng tháng đã đặt của năm này", () => {
    expect(b.nam.mucTieu).toBe(5_100_000_000);
    expect(b.nam.soThangDat).toBe(2);
    expect(b.nam.leRa).toBe(Math.round(2_000_000_000 + (3_100_000_000 * 10) / 31));
  });

  it("kế hoạch mẫu + dòng thông báo không có tiền", () => {
    const kh = keHoachMau(b);
    expect(kh[0].boPhan).toBe("Sale Page");
    expect(kh[0].viec.join(" ")).toContain("4 khách đã chốt");
    const tb = dongMucTieuThongBao(b);
    expect(tb).toContain("%");
    expect(tb).not.toMatch(/đ\b|₫/);
  });

  it("ngày 1: chưa có ngày trọn, không chia cho 0", () => {
    const d1 = tinhBamMucTieu({
      homNay: "2026-12-01",
      mucTieuThang: 3_100_000_000,
      nhomThang: [],
      nhom3Thang: [],
      homQua: 0,
      mucTieuNam: {},
      daDatNam: 0,
      donBay: DB,
    });
    expect(d1.ngayConLai).toBe(31);
    expect(d1.nhipThucTe).toBe(0);
    expect(d1.canHomNay).toBe(100_000_000);
    expect(d1.nam.phanTram).toBeNull();
  });
});

describe("trangThaiMucTieu", () => {
  it("phân mức", () => {
    expect(trangThaiMucTieu(null, 1, 1)).toBe("chua_dat_muc_tieu");
    expect(trangThaiMucTieu(100, 100, 100)).toBe("dat");
    expect(trangThaiMucTieu(100, 50, 100)).toBe("kip");
    expect(trangThaiMucTieu(100, 50, 92)).toBe("cham");
    expect(trangThaiMucTieu(100, 50, 80)).toBe("nguy");
  });
});

describe("keHoachMau chỉ bộ phận chậm nhịp", () => {
  it("bỏ bộ phận đang vượt mức lẽ ra", () => {
    const b = tinhBamMucTieu({
      homNay: "2026-12-11",
      mucTieuThang: 1_000,
      nhomThang: [
        { nhom: "web", ten: "Website", daDat: 300 },
        { nhom: "sale_page", ten: "Sale Page", daDat: 10 },
      ],
      nhom3Thang: [
        { nhom: "web", doanhThu: 1 },
        { nhom: "sale_page", doanhThu: 1 },
      ],
      homQua: 0,
      mucTieuNam: {},
      daDatNam: 0,
      donBay: DB,
    });
    expect(keHoachMau(b).map((k) => k.boPhan)).toEqual(["Sale Page"]);
  });
});
