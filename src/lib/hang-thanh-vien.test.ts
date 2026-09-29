import { describe, expect, it } from "vitest";
import { conThieuLenHang, hangThanhVien, isKhoaHangTv, khoangHangTv } from "@/lib/hang-thanh-vien";

describe("hạng thành viên", () => {
  it("đúng ngưỡng chủ chốt", () => {
    expect(hangThanhVien(4_999_999)).toBeNull();
    expect(hangThanhVien(5_000_000)?.khoa).toBe("silver");
    expect(hangThanhVien(49_999_999)?.giam).toBe(5);
    expect(hangThanhVien(50_000_000)?.khoa).toBe("gold");
    expect(hangThanhVien(99_999_999)?.giam).toBe(10);
    expect(hangThanhVien(100_000_000)?.khoa).toBe("diamond");
    expect(hangThanhVien(500_000_000)?.giam).toBe(12);
    expect(hangThanhVien(null)).toBeNull();
  });
  it("còn thiếu để lên hạng", () => {
    expect(conThieuLenHang(3_000_000)).toEqual(expect.objectContaining({ thieu: 2_000_000 }));
    expect(conThieuLenHang(60_000_000)?.hang.khoa).toBe("diamond");
    expect(conThieuLenHang(150_000_000)).toBeNull();
  });
});

describe("khoangHangTv — lọc theo hạng khớp đúng hangThanhVien", () => {
  it("khoảng từng hạng", () => {
    expect(khoangHangTv("silver")).toEqual({ tu: 5_000_000, den: 50_000_000 });
    expect(khoangHangTv("gold")).toEqual({ tu: 50_000_000, den: 100_000_000 });
    expect(khoangHangTv("diamond")).toEqual({ tu: 100_000_000, den: null });
  });
  it("mọi mức tiền rơi đúng một khoảng = hạng của nó", () => {
    for (const t of [0, 4_999_999, 5_000_000, 49_999_999, 50_000_000, 99_999_999, 100_000_000, 5e9]) {
      const trong = (["silver", "gold", "diamond"] as const).filter((k) => {
        const { tu, den } = khoangHangTv(k);
        return t >= tu && (den == null || t < den);
      });
      expect(trong).toEqual(hangThanhVien(t) ? [hangThanhVien(t)!.khoa] : []);
    }
  });
  it("isKhoaHangTv", () => {
    expect(isKhoaHangTv("gold")).toBe(true);
    expect(isKhoaHangTv("vip")).toBe(false);
    expect(isKhoaHangTv(undefined)).toBe(false);
  });
});
