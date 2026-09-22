import { describe, expect, it } from "vitest";
import {
  danhSachThang,
  laThangHopLe,
  ngayVnCua,
  nhanThang,
  soNgayCuaThang,
  thangVnCua,
  tinhTienDoThang,
} from "./muc-tieu";

// 18/09/2026 10:00 giờ VN = 03:00Z
const NOW = Date.UTC(2026, 8, 18, 3, 0, 0);

describe("mốc theo giờ VN", () => {
  it("thangVnCua / ngayVnCua: 23:30 VN ngày 30/09 vẫn là tháng 9, ngày 30", () => {
    const t = Date.UTC(2026, 8, 30, 16, 30); // 23:30 VN 30/09
    expect(thangVnCua(t)).toBe("2026-09");
    expect(ngayVnCua(t)).toBe(30);
    // 00:30 VN ngày 01/10 = 17:30Z 30/09 → đã sang tháng 10
    expect(thangVnCua(Date.UTC(2026, 8, 30, 17, 30))).toBe("2026-10");
  });

  it("soNgayCuaThang: tháng 2 năm nhuận", () => {
    expect(soNgayCuaThang("2026-02")).toBe(28);
    expect(soNgayCuaThang("2028-02")).toBe(29);
    expect(soNgayCuaThang("2026-09")).toBe(30);
    expect(soNgayCuaThang("2026-12")).toBe(31);
  });

  it("danhSachThang lùi qua năm", () => {
    expect(danhSachThang(4, Date.UTC(2026, 1, 10))).toEqual([
      "2026-02",
      "2026-01",
      "2025-12",
      "2025-11",
    ]);
  });

  it("laThangHopLe / nhanThang", () => {
    expect(laThangHopLe("2026-09")).toBe(true);
    expect(laThangHopLe("2026-13")).toBe(false);
    expect(laThangHopLe("26-09")).toBe(false);
    expect(nhanThang("2026-09")).toBe("09/2026");
  });
});

describe("tinhTienDoThang", () => {
  it("tháng hiện tại: ngày đã qua = hôm nay, còn lại = phần còn của tháng", () => {
    const r = tinhTienDoThang({
      thang: "2026-09",
      daDat: 426_000_000,
      mucTieu: 900_000_000,
      now: NOW,
    });
    expect(r.laThangHienTai).toBe(true);
    expect(r.soNgayThang).toBe(30);
    expect(r.ngayDaQua).toBe(18);
    expect(r.ngayConLai).toBe(12);
    expect(r.phanTram).toBe(47.3);
    expect(r.canMoiNgay).toBe(30_000_000);
    expect(r.conLaiMoiNgay).toBe(39_500_000);
    expect(r.thucTeMoiNgay).toBe(23_666_667);
    expect(r.duKienCuoiThang).toBe(23_666_667 * 30);
  });

  it("tháng đã qua: cả tháng đã trôi, không tính 'còn lại/ngày'", () => {
    const r = tinhTienDoThang({
      thang: "2026-08",
      daDat: 714_000_000,
      mucTieu: 700_000_000,
      now: NOW,
    });
    expect(r.laThangHienTai).toBe(false);
    expect(r.ngayDaQua).toBe(31);
    expect(r.ngayConLai).toBe(0);
    expect(r.phanTram).toBe(102);
    expect(r.conLaiMoiNgay).toBeNull();
  });

  it("tháng tương lai: chưa qua ngày nào", () => {
    const r = tinhTienDoThang({ thang: "2026-10", daDat: 0, mucTieu: 1, now: NOW });
    expect(r.ngayDaQua).toBe(0);
    expect(r.thucTeMoiNgay).toBe(0);
  });

  it("chưa đặt mục tiêu → phần trăm/cần-ngày null; đã vượt → còn lại/ngày = 0", () => {
    const chua = tinhTienDoThang({ thang: "2026-09", daDat: 5, mucTieu: null, now: NOW });
    expect(chua.phanTram).toBeNull();
    expect(chua.canMoiNgay).toBeNull();
    const vuot = tinhTienDoThang({
      thang: "2026-09",
      daDat: 1_000,
      mucTieu: 500,
      now: NOW,
    });
    expect(vuot.phanTram).toBe(200);
    expect(vuot.conLaiMoiNgay).toBe(0);
  });

  it("ngày cuối tháng (còn 0 ngày): còn lại/ngày = phần thiếu", () => {
    const cuoi = Date.UTC(2026, 8, 30, 3); // 30/09 10:00 VN
    const r = tinhTienDoThang({
      thang: "2026-09",
      daDat: 800,
      mucTieu: 1_000,
      now: cuoi,
    });
    expect(r.ngayDaQua).toBe(30);
    expect(r.ngayConLai).toBe(0);
    expect(r.conLaiMoiNgay).toBe(200);
  });
});
