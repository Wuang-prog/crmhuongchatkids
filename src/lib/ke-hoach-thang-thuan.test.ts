import { describe, expect, it } from "vitest";
import { canNhap, chiaTuan, lamTron, mucTieuNguoi, mucTieuNguon, quyThangToi, thangSau, tienDo, tinhKeHoach } from "@/lib/ke-hoach-thang-thuan";

// Số thật HCMAB 1–28/10/2026 (trang So sánh tháng).
const T10 = {
  doanhThuCrm: 1_158_286_095,
  doanhThuSan: 120_134_800,
  soDonCrm: 540,
  khachMoi: 236,
  khachCu: 198,
  khachTiemNang: 51 + 194,
  chiPhiQc: 237_801_517,
  tyLeHuy: 3.6,
  tyLeChamSoc: 47.2,
  soNgay: 28,
  ngayToi: 30,
};

describe("kế hoạch tháng tới", () => {
  it("tròn + quy nhịp + tháng sau", () => {
    expect(lamTron(1_234_000_001)).toBe(1_240_000_000);
    expect(quyThangToi(280, 28, 30)).toBe(300);
    expect(thangSau("2026-12")).toBe("2027-01");
  });

  it("mức Phấn đấu tháng 11: +10% nhịp tháng 10, tách đơn / khách / ngân sách QC", () => {
    const k = tinhKeHoach(T10, "phan_dau");
    // 1.158tr / 28 × 30 × 1,1 = 1.365tr → tròn 1,37 tỷ; Shopee 120tr → 141,6 → 145tr.
    expect(k.doanhThuCrm).toBe(1_370_000_000);
    expect(k.doanhThuSan).toBe(145_000_000);
    expect(k.giaTriTb).toBe(2_144_974);
    expect(k.soDon).toBe(Math.ceil(1_370_000_000 / 2_144_974));
    expect(k.kpi).toEqual({ tyLeHuyToiDa: 3.5, tyLeChamToiThieu: 80, tyLeQuayLaiToiThieu: 50, giaTriTbToiThieu: 2_144_974 });
    expect(k.donKhachCu! + k.donKhachMoi!).toBe(k.soDon);
    expect(k.khachTiemNangCan).toBeGreaterThan(k.donKhachMoi!);
    expect(k.nganSachQc).toBeGreaterThan(0);
  });

  it("ghi đè mục tiêu tay; không có chi phí QC → không gợi ý ngân sách", () => {
    const k = tinhKeHoach({ ...T10, chiPhiQc: 0 }, "an_toan", { doanhThuCrm: 1_500_000_000 });
    expect(k.doanhThuCrm).toBe(1_500_000_000);
    expect(k.nganSachQc).toBeNull();
  });

  it("chia tuần: tuần cuối 1–2 ngày gộp vào tuần trước, tổng đúng", () => {
    const t = chiaTuan(3_000, 30);
    expect(t.map((x) => [x.tuNgay, x.denNgay])).toEqual([[1, 7], [8, 14], [15, 21], [22, 30]]);
    expect(t.reduce((a, x) => a + x.mucTieu, 0)).toBe(3_000);
  });

  it("mục tiêu nhân viên: trung bình tháng có số × hệ số; không có số → null", () => {
    expect(mucTieuNguoi([326_000_000, 300_000_000, null], "an_toan")).toBe(330_000_000);
    expect(mucTieuNguoi([null, 0], "phan_dau")).toBeNull();
  });
  it("bỏ tháng làm dở (< 30% tháng cao nhất); không thấp hơn nhịp tháng này", () => {
    // Bùi Thương Huyền: 146,4 · 141,4 · 3 (tháng mới vào) → TB 143,9 nhưng nhịp hiện tại 146,4 → ×1,1 = 161 → 165tr.
    expect(mucTieuNguoi([146_400_000, 141_400_000, 3_000_000], "phan_dau")).toBe(165_000_000);
    // Vũ Phương Ly đang giảm: 100,5 · 156 · 125,4 → TB 127,3 ×1,1 = 140 → 145tr (kỳ vọng phục hồi).
    expect(mucTieuNguoi([100_500_000, 156_000_000, 125_400_000], "phan_dau")).toBe(145_000_000);
  });

  it("nguồn đang hụt > 20% → kỳ vọng phục hồi một nửa", () => {
    expect(mucTieuNguon(340_000_000, 507_000_000, "an_toan")).toBe(425_000_000);
    expect(mucTieuNguon(100_000_000, 105_000_000, "an_toan")).toBe(100_000_000);
  });

  it("cần nhập + tiến độ", () => {
    expect(canNhap(120, 30)).toBe(90);
    expect(canNhap(120, -5)).toBe(120);
    expect(canNhap(10, 50)).toBe(0);
    expect(tienDo(300, 1500, 10, 30)).toEqual({ tyLe: 20, kyVong: 33.3, cham: true });
    expect(tienDo(500, 1500, 10, 30)?.cham).toBe(false);
  });
});
