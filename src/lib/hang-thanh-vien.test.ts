import { describe, expect, it } from "vitest";
import { conThieuLenHang, hangThanhVien } from "@/lib/hang-thanh-vien";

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
