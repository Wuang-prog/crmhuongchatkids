import { describe, expect, it } from "vitest";
import { chuoiTiLeCuMoi, doanhThuMoiKhach, donMoiKhach, tiLeCuTrenMoi, tongNhom } from "@/lib/khach-moi-cu-thuan";

const n = (soKhach: number, soDon: number, doanhThu: number) => ({ soKhach, soDon, doanhThu });

describe("khách mới / tái mua", () => {
  it("tỉ lệ doanh thu cũ : mới", () => {
    expect(tiLeCuTrenMoi({ moi: n(10, 10, 100), cu: n(5, 8, 180) })).toBe(1.8);
    expect(chuoiTiLeCuMoi({ moi: n(10, 10, 100), cu: n(5, 8, 180) })).toBe("1,8 : 1");
  });
  it("không có khách mới thì không chia 0", () => {
    expect(tiLeCuTrenMoi({ moi: n(0, 0, 0), cu: n(5, 8, 180) })).toBeNull();
    expect(chuoiTiLeCuMoi({ moi: n(0, 0, 0), cu: n(5, 8, 180) })).toBe("chỉ có khách cũ");
    expect(chuoiTiLeCuMoi({ moi: n(0, 0, 0), cu: n(0, 0, 0) })).toBe("—");
  });
  it("đơn / khách và doanh thu / khách", () => {
    expect(donMoiKhach(n(3, 4, 0))).toBe(1.3);
    expect(donMoiKhach(n(0, 0, 0))).toBeNull();
    expect(doanhThuMoiKhach(n(3, 4, 1000))).toBe(333);
  });
  it("cộng nhóm", () => {
    expect(tongNhom(n(1, 2, 3), n(4, 5, 6))).toEqual(n(5, 7, 9));
  });
});
