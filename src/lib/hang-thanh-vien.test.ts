import { describe, expect, it } from "vitest";
import {
  chuanHoaDsHang,
  conThieuLenHang,
  HANG_TV_MAC_DINH,
  hangHieuLuc,
  hangThanhVien,
  khoangHangTv,
  taoKhoa,
  timHangTv,
  tongHieuLuc,
} from "@/lib/hang-thanh-vien";

describe("hạng thành viên — ngưỡng mặc định chủ chốt 30/09/2026", () => {
  it("Silver 5–20tr · Gold 20–40tr · Diamond 40–100tr · Platinum từ 100tr", () => {
    expect(hangThanhVien(0)).toBeNull();
    expect(hangThanhVien(4_999_999)).toBeNull();
    expect(hangThanhVien(5_000_000)?.khoa).toBe("silver");
    expect(hangThanhVien(19_999_999)?.khoa).toBe("silver");
    expect(hangThanhVien(20_000_000)?.khoa).toBe("gold");
    expect(hangThanhVien(39_999_999)?.khoa).toBe("gold");
    expect(hangThanhVien(40_000_000)?.khoa).toBe("diamond");
    expect(hangThanhVien(99_999_999)?.khoa).toBe("diamond");
    expect(hangThanhVien(100_000_000)?.khoa).toBe("platinum");
    expect(hangThanhVien(null)).toBeNull();
  });
  it("còn thiếu lên hạng", () => {
    expect(conThieuLenHang(15_000_000)).toEqual({ hang: timHangTv("gold"), thieu: 5_000_000 });
    expect(conThieuLenHang(150_000_000)).toBeNull();
  });
});

describe("khoangHangTv — lọc theo hạng khớp đúng hangThanhVien", () => {
  it("mọi mức tiền rơi đúng một khoảng = hạng của nó", () => {
    for (const t of [0, 4_999_999, 5e6, 19_999_999, 2e7, 39_999_999, 4e7, 99_999_999, 1e8, 5e9]) {
      const trong = HANG_TV_MAC_DINH.filter((h) => {
        const { tu, den } = khoangHangTv(h);
        return t >= tu && (den == null || t < den);
      }).map((h) => h.khoa);
      expect(trong).toEqual(hangThanhVien(t) ? [hangThanhVien(t)!.khoa] : []);
    }
  });
  it("hạng cao nhất không trần", () => {
    expect(khoangHangTv(timHangTv("platinum")!)).toEqual({ tu: 1e8, den: null });
    expect(khoangHangTv(timHangTv("silver")!)).toEqual({ tu: 5e6, den: 2e7 });
  });
});

describe("chuanHoaDsHang — admin tự chỉnh", () => {
  it("xếp lại từ cao xuống thấp + tạo mã từ tên", () => {
    const r = chuanHoaDsHang([
      { ten: "Đồng", tu: 1e6, giam: 2, mau: "bronze" },
      { ten: "Kim Cương", tu: 3e7, giam: 8, mau: "diamond" },
    ]);
    expect(r.ok && r.ds.map((h) => [h.khoa, h.tu])).toEqual([
      ["kim-cuong", 3e7],
      ["dong", 1e6],
    ]);
  });
  it("từ chối dữ liệu sai", () => {
    expect(chuanHoaDsHang([]).ok).toBe(false);
    expect(chuanHoaDsHang([{ ten: "", tu: 1 }]).ok).toBe(false);
    expect(chuanHoaDsHang([{ ten: "A", tu: 0 }]).ok).toBe(false);
    expect(chuanHoaDsHang([{ ten: "A", tu: 1, giam: 60 }]).ok).toBe(false);
    expect(chuanHoaDsHang([{ ten: "A", tu: 1 }, { ten: "a", tu: 2 }]).ok).toBe(false);
    expect(chuanHoaDsHang([{ ten: "A", tu: 5 }, { ten: "B", tu: 5 }]).ok).toBe(false);
  });
  it("màu lạ → silver; mặc định hợp lệ", () => {
    const r = chuanHoaDsHang([{ ten: "X", tu: 1, mau: "hack" }]);
    expect(r.ok && r.ds[0].mau).toBe("silver");
    expect(chuanHoaDsHang(HANG_TV_MAC_DINH)).toEqual({ ok: true, ds: HANG_TV_MAC_DINH });
    expect(taoKhoa("Platinum VIP!")).toBe("platinum-vip");
  });
});

describe("hangHieuLuc — admin nâng hạng tay là SÀN", () => {
  it("nâng khách chưa hạng / Silver lên Gold", () => {
    expect(hangHieuLuc(0, "gold")).toMatchObject({ khoa: "gold", nangTay: true });
    expect(hangHieuLuc(6e6, "gold")).toMatchObject({ khoa: "gold", nangTay: true });
  });
  it("tổng mua vượt hạng nâng → hạng theo tiền thắng", () => {
    expect(hangHieuLuc(5e7, "gold")).toMatchObject({ khoa: "diamond", nangTay: false });
  });
  it("không ghi đè / mã đã bị xoá → theo tổng mua", () => {
    expect(hangHieuLuc(6e6, null)).toMatchObject({ khoa: "silver", nangTay: false });
    expect(hangHieuLuc(6e6, "khong-con")).toMatchObject({ khoa: "silver", nangTay: false });
    expect(hangHieuLuc(0, null)).toBeNull();
  });
  it("tongHieuLuc khớp hangHieuLuc (dùng cho lọc SQL)", () => {
    for (const [t, g] of [[0, "gold"], [6e6, "platinum"], [5e7, "gold"], [3e6, null]] as const) {
      expect(hangThanhVien(tongHieuLuc(t, g))?.khoa ?? null).toBe(hangHieuLuc(t, g)?.khoa ?? null);
    }
  });
});
