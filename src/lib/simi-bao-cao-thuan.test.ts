import { describe, expect, it } from "vitest";
import { batThuong, canRa, chonSapHet, loiTuanMau, thongBaoSangBaoCao, type DuLieuSang } from "@/lib/simi-bao-cao-thuan";

const d = (o: Partial<DuLieuSang> = {}): DuLieuSang => ({
  ngay: "2026-11-30",
  homQua: { soDon: 20, doanhThu: 40_000_000, huyHoan: 1 },
  tb7: { soDon: 20, doanhThu: 40_000_000, huyHoan: 1 },
  leadMoi: 30,
  hangCho: 0,
  viecQuaHan: 0,
  nvKhongHoatDong: [],
  khoSapHet: [],
  duLieuBan: { khachTrung: 0, donLechNguon: 0, tenNhanhChuaNoi: [], theChuaNoi: [] },
  ...o,
});

describe("báo cáo sáng", () => {
  it("ngày bình thường: không bất thường", () => {
    expect(batThuong(d())).toEqual([]);
  });
  it("doanh thu tụt ≥30% → vàng, ≥50% → đỏ", () => {
    expect(batThuong(d({ homQua: { soDon: 10, doanhThu: 26_000_000, huyHoan: 0 } }))[0].muc).toBe("vang");
    expect(batThuong(d({ homQua: { soDon: 5, doanhThu: 15_000_000, huyHoan: 0 } }))[0].muc).toBe("do");
  });
  it("huỷ/hoàn tăng vọt, nhân viên im lặng, hàng chờ dồn", () => {
    const r = batThuong(d({ homQua: { soDon: 20, doanhThu: 40_000_000, huyHoan: 4 }, nvKhongHoatDong: ["A"], hangCho: 45 }));
    expect(r.map((x) => x.noiDung.slice(0, 12))).toEqual(["4 đơn huỷ/ho", "1 nhân viên ", "Hàng chờ còn"]);
  });
  it("mã sắp hết: chỉ mã bán chạy, đủ bán < 7 ngày, gấp nhất trước", () => {
    const r = chonSapHet([
      { name: "A", coTheBan: 10, ban30: 60 }, // 5 ngày
      { name: "B", coTheBan: 2, ban30: 30 }, // 2 ngày
      { name: "C", coTheBan: 1, ban30: 3 }, // bán chậm, bỏ
      { name: "D", coTheBan: 100, ban30: 60 }, // 50 ngày, bỏ
    ]);
    expect(r.map((x) => [x.ten, x.duNgay])).toEqual([
      ["B", 2],
      ["A", 5],
    ]);
  });
  it("dữ liệu cần rà + thông báo không có tiền", () => {
    const x = d({ duLieuBan: { khachTrung: 3, donLechNguon: 0, tenNhanhChuaNoi: [{ ten: "Telesale", soDon: 2 }], theChuaNoi: [] } });
    expect(canRa(x)).toHaveLength(2);
    expect(thongBaoSangBaoCao(x, []).noiDung).not.toMatch(/đ\b|\d{3}\.\d{3}/);
  });
});

it("lời tuần mẫu", () => {
  expect(
    loiTuanMau({ tuan: "tuần 23/11 – 29/11", ten: "Hằng", doi: "cham", diem: 61, hang: 2, tong: 6, diemTuanTruoc: 55, chiSo: {}, khachBoQuen: [] }),
  ).toContain("tăng 6 điểm");
});
