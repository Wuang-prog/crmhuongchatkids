import { describe, it, expect } from "vitest";
import {
  MAU_NHO_LUOT_XEM,
  gopFunnelTheoKhoa,
  laMauNhoLuotXem,
  tinhChiSoFunnel,
  tinhTiLeDienForm,
} from "./funnel-metrics";

describe("tinhTiLeDienForm — lead ÷ lượt xem", () => {
  it("số điển hình: 1.000 lượt xem → 70 lead = 7%", () => {
    expect(tinhTiLeDienForm(1000, 70)).toBeCloseTo(0.07, 10);
  });

  it("CHIA 0 — 0 lượt xem ra null, KHÔNG Infinity/NaN", () => {
    expect(tinhTiLeDienForm(0, 0)).toBeNull();
    // Trường hợp bẩn nhất: có lead nhưng CHƯA có lượt xem nào (landing chưa deploy beacon,
    // hoặc khách chặn JS) — vẫn phải là null chứ tuyệt đối không Infinity.
    expect(tinhTiLeDienForm(0, 5)).toBeNull();
    expect(Number.isFinite(tinhTiLeDienForm(0, 5) as number)).toBe(false);
    expect(tinhTiLeDienForm(null, 3)).toBeNull();
    expect(tinhTiLeDienForm(undefined, undefined)).toBeNull();
  });

  it("có lượt xem mà 0 lead → 0 (KHÁC null: 0% là sự thật, không phải 'chưa đo được')", () => {
    expect(tinhTiLeDienForm(240, 0)).toBe(0);
  });

  it("driver trả bigint dạng CHUỖI vẫn tính đúng", () => {
    expect(tinhTiLeDienForm("500", "25")).toBeCloseTo(0.05, 10);
  });

  it("KHÔNG kẹp trần 100% — lead > lượt xem là dấu hiệu đếm hụt, phải lộ ra", () => {
    expect(tinhTiLeDienForm(2, 5)).toBe(2.5);
  });
});

describe("laMauNhoLuotXem — mẫu nhỏ thì không được đọc %", () => {
  it(`dưới ${MAU_NHO_LUOT_XEM} lượt xem = mẫu nhỏ, từ ${MAU_NHO_LUOT_XEM} trở lên thì không`, () => {
    expect(MAU_NHO_LUOT_XEM).toBe(30);
    expect(laMauNhoLuotXem(0)).toBe(true);
    expect(laMauNhoLuotXem(29)).toBe(true);
    expect(laMauNhoLuotXem(30)).toBe(false);
    expect(laMauNhoLuotXem(1200)).toBe(false);
  });

  it("null/undefined/chuỗi rác → coi là mẫu nhỏ (an toàn: thà làm mờ còn hơn báo % ảo)", () => {
    expect(laMauNhoLuotXem(null)).toBe(true);
    expect(laMauNhoLuotXem(undefined)).toBe(true);
    expect(laMauNhoLuotXem(Number.NaN)).toBe(true);
  });
});

describe("tinhChiSoFunnel — tách CPL thành CPV × tỉ lệ điền form", () => {
  it("CPL = CPV ÷ tỉ lệ điền form (quan hệ bắc cầu phải đúng)", () => {
    const r = tinhChiSoFunnel({
      spend: 6_000_000,
      views: 1_200,
      crmLeads: 24,
      crmClosed: 6,
      crmRevenue: 12_000_000,
    });
    expect(r.cpv).toBe(5_000); // 6tr / 1.200 lượt xem
    expect(r.tiLeDienForm).toBeCloseTo(0.02, 10); // 24 / 1.200
    expect(r.cpl).toBe(250_000); // 6tr / 24 lead
    expect((r.cpv as number) / (r.tiLeDienForm as number)).toBeCloseTo(
      r.cpl as number,
      6,
    );
    // Các cột cũ vẫn nguyên công thức của /ads (ads-metrics.ts).
    expect(r.cpa).toBe(1_000_000);
    expect(r.tiLeChot).toBeCloseTo(0.25, 10);
    expect(r.roas).toBe(2);
  });

  it("hai landing cùng CPV nhưng khác tỉ lệ điền form → CPL chênh đúng theo tỉ lệ", () => {
    // Đây chính là kết quả cần đọc từ test ẩn giá: cùng tiền quảng cáo mỗi lượt xem,
    // trang đích tốt gấp đôi thì CPL rẻ đúng một nửa.
    const tot = tinhChiSoFunnel({
      spend: 3_000_000,
      views: 600,
      crmLeads: 60,
      crmClosed: 0,
      crmRevenue: 0,
    });
    const kem = tinhChiSoFunnel({
      spend: 3_000_000,
      views: 600,
      crmLeads: 30,
      crmClosed: 0,
      crmRevenue: 0,
    });
    expect(tot.cpv).toBe(kem.cpv);
    expect(tot.tiLeDienForm).toBeCloseTo(0.1, 10);
    expect(kem.tiLeDienForm).toBeCloseTo(0.05, 10);
    expect(kem.cpl).toBe(2 * (tot.cpl as number));
  });

  it("CHIA 0 — chưa tiêu / chưa có lượt xem / chưa có lead đều ra null", () => {
    const chuaTieu = tinhChiSoFunnel({
      spend: 0,
      views: 400,
      crmLeads: 20,
      crmClosed: 0,
      crmRevenue: 0,
    });
    expect(chuaTieu.cpv).toBeNull();
    expect(chuaTieu.cpl).toBeNull();
    expect(chuaTieu.tiLeDienForm).toBeCloseTo(0.05, 10);

    const chuaCoLuotXem = tinhChiSoFunnel({
      spend: 2_000_000,
      views: 0,
      crmLeads: 8,
      crmClosed: 2,
      crmRevenue: 4_000_000,
    });
    expect(chuaCoLuotXem.cpv).toBeNull();
    expect(chuaCoLuotXem.tiLeDienForm).toBeNull();
    // Lượt xem chưa đo được KHÔNG được làm hỏng CPL cũ — /ads vẫn đúng.
    expect(chuaCoLuotXem.cpl).toBe(250_000);

    const rong = tinhChiSoFunnel({
      spend: 0,
      views: 0,
      crmLeads: 0,
      crmClosed: 0,
      crmRevenue: 0,
    });
    expect(rong.cpv).toBeNull();
    expect(rong.cpl).toBeNull();
    expect(rong.tiLeDienForm).toBeNull();
    expect(rong.tiLeChot).toBeNull();
    expect(rong.roas).toBeNull();
  });
});

describe("gopFunnelTheoKhoa — gộp nhiều campaign / nhiều dòng SQL", () => {
  it("gộp ĐÚNG 3 campaign từ 2 nguồn (page_views + leads) vào 1 map", () => {
    const g = gopFunnelTheoKhoa(
      [
        // Dòng từ bảng page_views (chỉ có views)
        { khoa: "camp_A", views: 1200 },
        { khoa: "camp_B", views: 800 },
        { khoa: "camp_C", views: 20 },
        // Dòng từ bảng leads (leads + closed + revenue), driver trả bigint dạng CHUỖI
        { khoa: "camp_A", leads: 60, closed: 12, revenue: "24000000" },
        { khoa: "camp_B", leads: 16, closed: 2, revenue: "4000000" },
        { khoa: "camp_C", leads: 1, closed: 0, revenue: "0" },
      ],
      "(không có campaign)",
    );

    expect(g.size).toBe(3);
    expect(g.get("camp_A")).toEqual({
      views: 1200,
      crmLeads: 60,
      crmClosed: 12,
      crmRevenue: 24_000_000,
    });
    expect(g.get("camp_B")).toEqual({
      views: 800,
      crmLeads: 16,
      crmClosed: 2,
      crmRevenue: 4_000_000,
    });
    // camp_C: mẫu nhỏ → UI làm mờ, nhưng dữ liệu vẫn phải gộp đủ.
    expect(g.get("camp_C")?.views).toBe(20);
    expect(laMauNhoLuotXem(g.get("camp_C")!.views)).toBe(true);
    expect(laMauNhoLuotXem(g.get("camp_B")!.views)).toBe(false);
  });

  it("cộng dồn khi cùng khóa xuất hiện nhiều lần (nhiều slug chung 1 campaign)", () => {
    const g = gopFunnelTheoKhoa(
      [
        { khoa: "camp_A", views: 500 },
        { khoa: "camp_A", views: 700 },
        { khoa: "camp_A", leads: 30 },
        { khoa: "camp_A", leads: 30, closed: 5, revenue: 1_000_000 },
      ],
      "(trống)",
    );
    expect(g.get("camp_A")).toEqual({
      views: 1200,
      crmLeads: 60,
      crmClosed: 5,
      crmRevenue: 1_000_000,
    });
  });

  it("khóa null/rỗng gom vào khoaTrong — KHÔNG biến mất im lặng", () => {
    const g = gopFunnelTheoKhoa(
      [
        { khoa: null, views: 40 },
        { khoa: "", views: 10 },
        { khoa: undefined, leads: 3 },
        { khoa: "camp_A", views: 100, leads: 9 },
      ],
      "(không có campaign)",
    );
    expect(g.get("(không có campaign)")).toEqual({
      views: 50,
      crmLeads: 3,
      crmClosed: 0,
      crmRevenue: 0,
    });
    expect(g.get("camp_A")?.views).toBe(100);
    // Tổng lượt xem không được hụt dòng nào.
    const tong = [...g.values()].reduce((n, v) => n + v.views, 0);
    expect(tong).toBe(150);
  });

  it("campaign CÓ lượt xem nhưng CHƯA có lead nào vẫn là 1 dòng (tỉ lệ 0%, không phải '—')", () => {
    const g = gopFunnelTheoKhoa([{ khoa: "camp_moi", views: 350 }], "(trống)");
    const r = g.get("camp_moi")!;
    expect(r).toEqual({
      views: 350,
      crmLeads: 0,
      crmClosed: 0,
      crmRevenue: 0,
    });
    expect(tinhTiLeDienForm(r.views, r.crmLeads)).toBe(0);
  });

  it("campaign có lead nhưng CHƯA có lượt xem (landing cũ chưa gắn beacon) → tỉ lệ null", () => {
    const g = gopFunnelTheoKhoa([{ khoa: "camp_cu", leads: 12 }], "(trống)");
    const r = g.get("camp_cu")!;
    expect(r.views).toBe(0);
    expect(r.crmLeads).toBe(12);
    expect(tinhTiLeDienForm(r.views, r.crmLeads)).toBeNull();
  });
});
