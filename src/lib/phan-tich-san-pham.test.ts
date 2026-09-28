import { describe, expect, it } from "vitest";
import {
  nhanXetSanPham,
  phanTram,
  tangGiam,
  tiLeHuy,
  type PhanTichSp,
} from "@/lib/phan-tich-san-pham";

const sp = (x: Partial<PhanTichSp>): PhanTichSp => ({
  nhanhId: null,
  ten: "SP",
  soLuong: 10,
  soLuongTang: 0,
  doanhThu: 1_000_000,
  doanhThuKyTruoc: 1_000_000,
  soDon: 10,
  soKhach: 10,
  khachCu: 0,
  soDonHuy: 0,
  ...x,
});

describe("số phân tích", () => {
  it("phần trăm / tăng giảm / huỷ", () => {
    expect(phanTram(1, 4)).toBe(25);
    expect(phanTram(1, 0)).toBeNull();
    expect(tangGiam(150, 100)).toBe(50);
    expect(tangGiam(50, 100)).toBe(-50);
    expect(tangGiam(50, 0)).toBeNull();
    expect(tiLeHuy({ soDon: 8, soDonHuy: 2 })).toBe(20);
  });
});

describe("nhanXetSanPham", () => {
  it("cảnh báo lên trước, đủ các loại", () => {
    const ds = [
      sp({ ten: "Canxi", doanhThu: 6_000_000, doanhThuKyTruoc: 4_000_000, soKhach: 20, khachCu: 8 }),
      sp({ ten: "D3K2", doanhThu: 1_000_000, doanhThuKyTruoc: 2_000_000, soDonHuy: 3, soDon: 7 }),
      sp({ ten: "Gạc", doanhThuKyTruoc: 0, soLuongTang: 5 }),
    ];
    const nx = nhanXetSanPham(ds, 10_000_000);
    expect(nx[0].loai).toBe("canh_bao");
    const chu = nx.map((n) => n.noiDung).join("\n");
    expect(chu).toContain("D3K2: 30% đơn bị huỷ/hoàn");
    expect(chu).toContain("D3K2 giảm 50%");
    expect(chu).toContain("Canxi tăng 50%");
    expect(chu).toContain("Canxi: 40% khách là khách cũ");
    expect(nx.length).toBeLessThanOrEqual(5);
  });
  it("không có gì đáng nói thì không bịa nhận xét", () => {
    expect(nhanXetSanPham([sp({})], 10_000_000)).toEqual([]);
    expect(nhanXetSanPham([], 0)).toEqual([]);
  });
});
