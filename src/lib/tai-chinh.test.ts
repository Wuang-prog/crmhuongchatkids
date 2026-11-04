import { describe, expect, it } from "vitest";
import { laLoaiChiPhi, tinhTaiChinh } from "./tai-chinh";

describe("tinhTaiChinh", () => {
  it("doanh thu gồm Shopee: lợi nhuận trừ thêm phí sàn", () => {
    const kq = tinhTaiChinh({ doanhThu: 1000, giaVonPhanTram: 50, chiPhi: { adsMeta: 100, theoLoai: {} }, phiSan: 200 });
    expect(kq.phiSan).toBe(200);
    expect(kq.loiNhuan).toBe(200);
  });
  it("lợi nhuận = doanh thu − giá vốn − chi phí PR − chi phí vận hành", () => {
    const r = tinhTaiChinh({
      doanhThu: 500_000_000,
      giaVonPhanTram: 35,
      chiPhi: {
        adsMeta: 100_000_000,
        theoLoai: { kol: 20_000_000, tien_nha: 15_000_000, dien_nuoc: 3_000_000 },
      },
    });
    expect(r.giaVon).toBe(175_000_000);
    expect(r.chiPhiPr).toBe(120_000_000); // ads Meta + KOL
    expect(r.chiPhiVanHanh).toBe(18_000_000);
    expect(r.loiNhuan).toBe(500_000_000 - 175_000_000 - 120_000_000 - 18_000_000);
    expect(r.tiLePr).toBe(24); // 120/500
    expect(r.canhBao).toEqual([]);
  });

  it("'ads' nhập tay CỘNG THÊM vào PR (ngoài Meta), không thay thế", () => {
    const r = tinhTaiChinh({
      doanhThu: 100,
      giaVonPhanTram: 0,
      chiPhi: { adsMeta: 30, theoLoai: { ads: 5 } },
    });
    expect(r.chiPhiPr).toBe(35);
  });

  it("chưa khai % giá vốn → vẫn tính nhưng CẢNH BÁO lợi nhuận cao hơn thật", () => {
    const r = tinhTaiChinh({ doanhThu: 100, giaVonPhanTram: null, chiPhi: { adsMeta: 10, theoLoai: {} } });
    expect(r.giaVon).toBeNull();
    expect(r.loiNhuan).toBe(90);
    expect(r.canhBao.join(" ")).toMatch(/giá vốn/);
  });

  it("Meta lỗi (null) KHÁC 0: tính phần còn lại + cảnh báo thiếu ads", () => {
    const r = tinhTaiChinh({ doanhThu: 100, giaVonPhanTram: 30, chiPhi: { adsMeta: null, theoLoai: { kol: 10 } } });
    expect(r.chiPhiPr).toBe(10);
    expect(r.canhBao.join(" ")).toMatch(/Meta/);
  });

  it("chưa có doanh thu → tỉ lệ null (hiện '—'), lợi nhuận âm đúng bằng chi phí", () => {
    const r = tinhTaiChinh({ doanhThu: 0, giaVonPhanTram: 35, chiPhi: { adsMeta: 50, theoLoai: {} } });
    expect(r.tiLePr).toBeNull();
    expect(r.bienLoiNhuan).toBeNull();
    expect(r.loiNhuan).toBe(-50);
  });
});

describe("laLoaiChiPhi", () => {
  it("chỉ nhận đúng 6 loại khai trong CSDL (CHECK constraint)", () => {
    expect(laLoaiChiPhi("tien_nha")).toBe(true);
    expect(laLoaiChiPhi("tiền nhà")).toBe(false);
    expect(laLoaiChiPhi(undefined)).toBe(false);
  });
});

describe("quảng cáo theo kênh (02/10/2026)", () => {
  it("Meta nhập tay THAY số Meta tự lấy — không cộng hai lần, không cảnh báo thiếu Meta", () => {
    const r = tinhTaiChinh({
      doanhThu: 1000,
      giaVonPhanTram: 0,
      chiPhi: { adsMeta: 300, theoLoai: { ads_meta: 250, ads_shopee: 50, ads_tiktok: 40, ads_web: 10 } },
    });
    expect(r.chiPhiPr).toBe(350);
    const loi = tinhTaiChinh({ doanhThu: 1000, giaVonPhanTram: 0, chiPhi: { adsMeta: null, theoLoai: { ads_meta: 100 } } });
    expect(loi.canhBao.join(" ")).not.toMatch(/Meta/);
  });
  it("chưa nhập Meta tay → vẫn dùng số tự lấy + cộng các kênh khác", () => {
    const r = tinhTaiChinh({ doanhThu: 1000, giaVonPhanTram: 0, chiPhi: { adsMeta: 300, theoLoai: { ads_shopee: 50 } } });
    expect(r.chiPhiPr).toBe(350);
  });
  it("4 loại mới hợp lệ", () => {
    for (const l of ["ads_meta", "ads_shopee", "ads_tiktok", "ads_web"]) expect(laLoaiChiPhi(l)).toBe(true);
  });
});
