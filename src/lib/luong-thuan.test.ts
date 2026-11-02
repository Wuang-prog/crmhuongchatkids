import { describe, expect, it } from "vitest";
import { docCongThuc, kyCuaThang, tinhLuong, type ThanhPhan } from "./luong-thuan";

describe("tinhLuong", () => {
  it("CSKH: 4tr + 1% doanh thu", () => {
    const ct: ThanhPhan[] = [{ loai: "co_dinh", tien: 4_000_000 }, { loai: "pt_doanh_thu", pt: 1 }];
    const r = tinhLuong(ct, { dt: 150_000_000 }, {});
    expect(r.tong).toBe(5_500_000);
    expect(r.chiSo.dt.nguon).toBe("tu_dong");
  });

  it("kho: lương cứng + đơn nội / tỉnh / sàn", () => {
    const ct: ThanhPhan[] = [{ loai: "co_dinh", tien: 2_200_000 }, { loai: "don_van_chuyen", noi: 10_000, tinh: 11_000, san: 7_000 }];
    const r = tinhLuong(ct, { donNoi: 20, donTinh: 400, donSan: 50 }, {});
    expect(r.tong).toBe(2_200_000 + 200_000 + 4_400_000 + 350_000);
  });

  it("số nhập tay thắng số tự động; thưởng / trừ khác", () => {
    const ct: ThanhPhan[] = [{ loai: "pt_doanh_thu", pt: 1.5 }, { loai: "lieu_trinh", donGia: 20_000 }];
    const r = tinhLuong(ct, { dt: 100_000_000, lieuTrinh: 3 }, { dt: "80000000", thuongKhac: 100000, truKhac: "50000" });
    expect(r.tong).toBe(1_200_000 + 60_000 + 100_000 - 50_000);
    expect(r.chiSo.dt.nguon).toBe("nhap");
  });

  it("sàn = 1,5% × (thành công − hoàn huỷ − ads)", () => {
    const r = tinhLuong([{ loai: "pt_san", pt: 1.5 }], { dtSan: 100_000_000, adsSan: 10_000_000 }, { cpHoanSan: 2_000_000 });
    expect(r.tong).toBe(1_320_000);
    expect(tinhLuong([{ loai: "pt_san", pt: 1.5 }], { dtSan: 100_000_000, adsSan: 0 }, {}).chiSo.cpHoanSan.nguon).toBe("bang0");
  });

  it("thiếu số → 0, đánh dấu thiếu; sàn không âm", () => {
    const r = tinhLuong([{ loai: "theo_bai", donGia: 20_000 }, { loai: "pt_san", pt: 1.5 }], { dtSan: 1_000_000, adsSan: 2_000_000 }, {});
    expect(r.chiSo.soBai.nguon).toBe("thieu");
    expect(r.tong).toBe(0);
  });

  it("% lợi nhuận nguồn: nhập tay lợi nhuận thì đè cả số", () => {
    const r = tinhLuong([{ loai: "pt_loi_nhuan_nguon", pt: 20, nguon: "TLsale" }], {}, { "lnNguon:tlsale": 10_000_000 });
    expect(r.tong).toBe(2_000_000);
  });

  it("lợi nhuận TLS = DT − giá vốn − lương (phần khác của người đó) − chi phí", () => {
    const ct: ThanhPhan[] = [
      { loai: "pt_loi_nhuan_nguon", pt: 20, nguon: "TLsale" },
      { loai: "pt_doanh_thu_nguon", pt: 4, nguon: "TLsale" },
    ];
    // lương 4% × 100tr = 4tr; LN = 100 − 40 − 4 − 6 = 50tr → 20% = 10tr.
    const r = tinhLuong(ct, { "dtNguon:tlsale": 100_000_000, "gvNguon:tlsale": 40_000_000 }, { "cpNguon:tlsale": 6_000_000 });
    expect(r.tong).toBe(4_000_000 + 10_000_000);
    // chi phí bỏ trống = 0, không tính "cần nhập"
    const r2 = tinhLuong(ct, { "dtNguon:tlsale": 100_000_000, "gvNguon:tlsale": 40_000_000 }, {});
    expect(r2.chiSo["cpNguon:tlsale"].nguon).toBe("bang0");
    expect(r2.tong).toBe(4_000_000 + 11_200_000);
    expect(Object.values(r2.chiSo).some((c) => c.nguon === "thieu")).toBe(false);
  });
});

describe("docCongThuc / kyCuaThang", () => {
  it("chặn loại lạ, số âm, % > 100", () => {
    expect(docCongThuc([{ loai: "x" }])).toBeNull();
    expect(docCongThuc([{ loai: "co_dinh", tien: -1 }])).toBeNull();
    expect(docCongThuc([{ loai: "pt_ads", pt: 101 }])).toBeNull();
    expect(docCongThuc([{ loai: "pt_doanh_thu_nguon", pt: 1, nguon: " Web " }])).toEqual([{ loai: "pt_doanh_thu_nguon", pt: 1, nguon: "Web" }]);
  });
  it("tháng 12 sang năm sau", () => {
    const k = kyCuaThang("2026-12")!;
    expect(k.from.toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(k.to.toISOString()).toBe("2026-12-31T16:59:59.999Z");
    expect(kyCuaThang("2026-13")).toBeNull();
  });
});

describe("lương theo ngày", () => {
  it("lương cứng ÷ số ngày, số nhập tay chia đều", async () => {
    const { congThucTheoNgay, chiaNhapTheoNgay } = await import("./luong-thuan");
    const ct: ThanhPhan[] = [{ loai: "co_dinh", tien: 3_100_000 }, { loai: "theo_bai", donGia: 20_000 }];
    const r = tinhLuong(congThucTheoNgay(ct, 31), {}, chiaNhapTheoNgay({ soBai: 310, ghiChu: "x" }, 31));
    expect(r.tong).toBe(100_000 + 200_000);
  });
});
