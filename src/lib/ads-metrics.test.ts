import { describe, it, expect } from "vitest";
import {
  CPL_MUC_TIEU,
  CPL_NGUONG_DO,
  MAU_NHO_TOI_THIEU,
  gopCrmTheoKhoa,
  laMauNho,
  mucCpl,
  sapXepTheoCpl,
  tinhChiSoAds,
} from "./ads-metrics";

describe("tinhChiSoAds — CPL/CPA/tỉ lệ chốt/ROAS", () => {
  it("số thật prod: ad 45 lead → 18 chốt = 40,0%, ROAS từ 37,17tr doanh thu", () => {
    const r = tinhChiSoAds({
      spend: 9_000_000,
      crmLeads: 45,
      crmClosed: 18,
      crmRevenue: 37_170_000,
    });
    expect(r.cpl).toBe(200_000);
    expect(r.cpa).toBe(500_000);
    expect(r.tiLeChot).toBeCloseTo(0.4, 10);
    expect(r.roas).toBeCloseTo(4.13, 2);
  });

  it("CHIA 0 — 0 lead / 0 chốt / 0 chi tiêu đều ra null, KHÔNG Infinity/NaN", () => {
    const khongLead = tinhChiSoAds({
      spend: 5_000_000,
      crmLeads: 0,
      crmClosed: 0,
      crmRevenue: 0,
    });
    expect(khongLead.cpl).toBeNull();
    expect(khongLead.cpa).toBeNull();
    expect(khongLead.tiLeChot).toBeNull();
    expect(khongLead.roas).toBeNull();

    // Có lead nhưng chưa chốt: tỉ lệ chốt = 0 (KHÁC null — 0% là thông tin thật),
    // CPA/ROAS vẫn null vì mẫu số = 0.
    const chuaChot = tinhChiSoAds({
      spend: 3_000_000,
      crmLeads: 10,
      crmClosed: 0,
      crmRevenue: 0,
    });
    expect(chuaChot.cpl).toBe(300_000);
    expect(chuaChot.tiLeChot).toBe(0);
    expect(chuaChot.cpa).toBeNull();
    expect(chuaChot.roas).toBeNull();

    // Chi tiêu 0 (ad mới bật / hết ngân sách) → CPL/CPA/ROAS null, tỉ lệ chốt vẫn tính.
    const khongChi = tinhChiSoAds({
      spend: 0,
      crmLeads: 4,
      crmClosed: 1,
      crmRevenue: 1_000_000,
    });
    expect(khongChi.cpl).toBeNull();
    expect(khongChi.cpa).toBeNull();
    expect(khongChi.roas).toBeNull();
    expect(khongChi.tiLeChot).toBe(0.25);
  });

  it("bigint kiểu CHUỖI từ driver Neon vẫn ra số (không nối chuỗi)", () => {
    const r = tinhChiSoAds({
      spend: 1_000_000,
      crmLeads: "10",
      crmClosed: "2",
      crmRevenue: "5000000",
    });
    expect(r.cpl).toBe(100_000);
    expect(r.cpa).toBe(500_000);
    expect(r.roas).toBe(5);
  });
});

describe("mucCpl — màu theo ngưỡng (biên 300k / 600k)", () => {
  it("BIÊN 300k: đúng 300.000 = xanh (đạt mục tiêu), 300.001 = vàng", () => {
    expect(mucCpl(CPL_MUC_TIEU)).toBe("xanh");
    expect(mucCpl(299_999)).toBe("xanh");
    expect(mucCpl(CPL_MUC_TIEU + 1)).toBe("vang");
  });

  it("BIÊN 600k: đúng 600.000 = vàng, 600.001 = đỏ", () => {
    expect(mucCpl(CPL_NGUONG_DO)).toBe("vang");
    expect(mucCpl(CPL_NGUONG_DO + 1)).toBe("do");
    expect(mucCpl(1_200_000)).toBe("do");
  });

  it("chưa có CPL (null/NaN) → không tô màu", () => {
    expect(mucCpl(null)).toBeNull();
    expect(mucCpl(undefined)).toBeNull();
    expect(mucCpl(Number.NaN)).toBeNull();
    expect(mucCpl(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("laMauNho — chặn quyết định trên nhiễu", () => {
  it(`< ${MAU_NHO_TOI_THIEU} lead = mẫu nhỏ; đúng ${MAU_NHO_TOI_THIEU} lead thì KHÔNG`, () => {
    expect(laMauNho(0)).toBe(true);
    expect(laMauNho(9)).toBe(true);
    expect(laMauNho(MAU_NHO_TOI_THIEU)).toBe(false);
    expect(laMauNho(45)).toBe(false);
  });

  it("ad 13 lead (HCMAB thật) KHÔNG bị coi là mẫu nhỏ, ad 5 lead thì có", () => {
    expect(laMauNho(13)).toBe(false);
    expect(laMauNho(5)).toBe(true);
  });
});

describe("gopCrmTheoKhoa — gộp lead theo ad", () => {
  it("gộp dòng đếm lead + dòng đếm chốt/doanh thu của cùng ad thành 1 bản ghi", () => {
    const m = gopCrmTheoKhoa(
      [
        { khoa: "120247541801650634", leads: 45 },
        { khoa: "120247493869460634", leads: 15 },
        { khoa: "120247541801650634", closed: 18, revenue: "37170000" },
        { khoa: "120247493869460634", closed: 2, revenue: "2870000" },
      ],
      "(không có ad)",
    );
    expect(m.get("120247541801650634")).toEqual({
      crmLeads: 45,
      crmClosed: 18,
      crmRevenue: 37_170_000,
    });
    expect(m.get("120247493869460634")).toEqual({
      crmLeads: 15,
      crmClosed: 2,
      crmRevenue: 2_870_000,
    });
  });

  it("cùng ad nằm ở NHIỀU dòng SQL (khác adset) thì cộng dồn, không ghi đè", () => {
    const m = gopCrmTheoKhoa(
      [
        { khoa: "ad1", leads: 3 },
        { khoa: "ad1", leads: 4 },
        { khoa: "ad1", closed: 1, revenue: 1_000_000 },
        { khoa: "ad1", closed: 2, revenue: 2_000_000 },
      ],
      "(không có ad)",
    );
    expect(m.get("ad1")).toEqual({
      crmLeads: 7,
      crmClosed: 3,
      crmRevenue: 3_000_000,
    });
  });

  it("lead KHÔNG có ad_id (null/rỗng) gom vào 1 nhóm, không biến mất im lặng", () => {
    const m = gopCrmTheoKhoa(
      [
        { khoa: null, leads: 6 },
        { khoa: "", leads: 2 },
        { khoa: undefined, closed: 1, revenue: 500_000 },
        { khoa: "ad1", leads: 1 },
      ],
      "(không có ad)",
    );
    expect(m.get("(không có ad)")).toEqual({
      crmLeads: 8,
      crmClosed: 1,
      crmRevenue: 500_000,
    });
    expect(m.get("ad1")?.crmLeads).toBe(1);
    expect(m.size).toBe(2);
  });
});

describe("sapXepTheoCpl — rẻ nhất lên đầu", () => {
  it("CPL tăng dần, dòng chưa có CPL xuống cuối (sắp theo chi tiêu)", () => {
    const out = sapXepTheoCpl([
      { id: "d", cpl: null, spend: 0 },
      { id: "c", cpl: 800_000, spend: 8_000_000 },
      { id: "a", cpl: 200_000, spend: 9_000_000 },
      { id: "e", cpl: null, spend: 500_000 },
      { id: "b", cpl: 450_000, spend: 1_000_000 },
    ]);
    expect(out.map((r) => r.id)).toEqual(["a", "b", "c", "e", "d"]);
  });

  it("không đụng mảng gốc (pure)", () => {
    const goc = [
      { id: "x", cpl: 900_000, spend: 1 },
      { id: "y", cpl: 100_000, spend: 1 },
    ];
    const out = sapXepTheoCpl(goc);
    expect(goc.map((r) => r.id)).toEqual(["x", "y"]);
    expect(out.map((r) => r.id)).toEqual(["y", "x"]);
  });
});
