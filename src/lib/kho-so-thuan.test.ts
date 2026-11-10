import { describe, expect, it } from "vitest";
import { congXnt, coSoLieu, lapSoChiTiet, tinhXnt, type ButToanSo } from "./kho-so-thuan";

const bt = (luc: string, sl: number, giaTri: number | null = null, loai = sl > 0 ? "phieu_crm" : "don"): ButToanSo => ({
  luc: `${luc}T10:00:00+07:00`,
  sl,
  giaTri,
  loai,
  chungTu: "",
  dienGiai: "",
  phieuId: null,
  donId: null,
});

describe("tổng hợp tồn kho", () => {
  it("phần có giá thật giữ nguyên, phần chưa giá tính theo giá vốn, cuối = đầu + nhập − xuất", () => {
    const x = tinhXnt({ dauSl: 10, dauGtThuc: 0, dauKg: 10, nhapSl: 5, nhapGtThuc: 600, nhapKg: 0, xuatSl: 3 }, 100);
    expect(x).toEqual({ dauSl: 10, dauGt: 1000, nhapSl: 5, nhapGt: 600, xuatSl: 3, xuatGt: 300, cuoiSl: 12, cuoiGt: 1300 });
    expect(congXnt([x, x]).cuoiSl).toBe(24);
    expect(coSoLieu({ ...x, dauSl: 0, nhapSl: 0, xuatSl: 0 })).toBe(false);
  });
});

describe("sổ chi tiết", () => {
  it("bút toán trước kỳ và tồn đầu vào số dư đầu kỳ, trong kỳ có tồn chạy", () => {
    const ds = [bt("2026-10-20", 10, null, "ton_dau"), bt("2026-10-25", -2), bt("2026-11-02", 5, 500), bt("2026-11-03", -4)];
    const s = lapSoChiTiet(ds, new Date("2026-11-01T00:00:00+07:00"), 90);
    expect(s.dau).toEqual({ sl: 8, gt: 720 });
    expect(s.dong.map((d) => [d.nhapSl, d.xuatSl, d.tonSl, d.tonGt])).toEqual([
      [5, 0, 13, 1220],
      [0, 4, 9, 860],
    ]);
    expect(s.dong[0].donGia).toBe(100);
    expect(s.cuoi).toMatchObject({ dauSl: 8, nhapSl: 5, xuatSl: 4, cuoiSl: 9, cuoiGt: 860 });
  });

  it("tồn đầu kiểm kê nằm trong kỳ vẫn là số dư đầu, không tính là nhập", () => {
    const s = lapSoChiTiet([bt("2026-11-05", 7, 700, "ton_dau")], new Date("2026-11-01T00:00:00+07:00"), 0);
    expect(s.dau).toEqual({ sl: 7, gt: 700 });
    expect(s.dong).toEqual([]);
  });
});
