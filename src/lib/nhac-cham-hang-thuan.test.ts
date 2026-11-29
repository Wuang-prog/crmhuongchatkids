import { describe, expect, it } from "vitest";
import { HANG_TV_MAC_DINH as DS } from "@/lib/hang-thanh-vien";
import { docNguong, tongToiThieuXet, xepNhac } from "@/lib/nhac-cham-hang-thuan";

const NAY = new Date("2026-11-29T03:00:00Z");
const truoc = (ngay: number) => new Date(NAY.getTime() - ngay * 86_400_000);

describe("nhắc chăm theo hạng", () => {
  it("Bạc lâu chưa mua + chưa từng chăm", () => {
    const k = xepNhac({ tongMua: 6_000_000, ghiDe: null, muaCuoi: truoc(90), chamCuoi: null }, DS, NAY);
    expect(k.hang?.khoa).toBe("silver");
    expect(k.lauChuaMua).toBe(true);
    expect(k.lauChuaCham).toBe(true);
    expect(k.soNgayMua).toBe(90);
    expect(k.lenHang).toEqual({ hang: expect.objectContaining({ khoa: "gold" }), thieu: 14_000_000 });
    expect(k.sapLenHang).toBe(false);
  });

  it("mới mua, mới chăm → không nhắc", () => {
    const k = xepNhac({ tongMua: 25_000_000, ghiDe: null, muaCuoi: truoc(10), chamCuoi: truoc(3) }, DS, NAY);
    expect(k.lauChuaMua || k.lauChuaCham || k.sapLenHang).toBe(false);
  });

  it("sắp lên hạng: thiếu ≤ 20% ngưỡng hạng kế", () => {
    expect(xepNhac({ tongMua: 17_000_000, ghiDe: null, muaCuoi: truoc(5), chamCuoi: truoc(1) }, DS, NAY).sapLenHang).toBe(true);
    expect(xepNhac({ tongMua: 15_000_000, ghiDe: null, muaCuoi: truoc(5), chamCuoi: truoc(1) }, DS, NAY).sapLenHang).toBe(false);
  });

  it("chưa có hạng: chỉ nhắc khi sắp lên Bạc, không nhắc lâu chưa mua/chăm", () => {
    const k = xepNhac({ tongMua: 4_200_000, ghiDe: null, muaCuoi: truoc(200), chamCuoi: null }, DS, NAY);
    expect(k.hang).toBeNull();
    expect(k.sapLenHang).toBe(true);
    expect(k.lenHang?.thieu).toBe(800_000);
    expect(k.lauChuaMua).toBe(false);
    expect(k.lauChuaCham).toBe(false);
  });

  it("hạng ghi đè là sàn: thiếu tính từ ngưỡng hạng được nâng", () => {
    const k = xepNhac({ tongMua: 3_000_000, ghiDe: "gold", muaCuoi: truoc(1), chamCuoi: truoc(1) }, DS, NAY);
    expect(k.hang?.khoa).toBe("gold");
    expect(k.lenHang?.thieu).toBe(20_000_000);
  });

  it("hạng cao nhất không còn lên hạng", () => {
    expect(xepNhac({ tongMua: 150_000_000, ghiDe: null, muaCuoi: truoc(1), chamCuoi: truoc(1) }, DS, NAY).lenHang).toBeNull();
  });

  it("ngưỡng lọc sơ bộ + đọc tham số", () => {
    expect(tongToiThieuXet(DS)).toBe(4_000_000);
    expect(docNguong({ mua: "30", cham: "abc" })).toMatchObject({ ngayMua: 30, ngayCham: 14 });
    expect(docNguong({ mua: "9999" }).ngayMua).toBe(60);
  });
});
