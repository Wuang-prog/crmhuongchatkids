import { describe, expect, it } from "vitest";
import { bangLoaiPage, chiMetaTheoPage, nhanPage, pageCuaCampaign, pageCuaDong, tongTheoLoai } from "@/lib/chi-phi-page";
import { pageHopLe } from "@/lib/tai-chinh";

describe("page của campaign Meta theo tiền tố tên", () => {
  it("KBHC = Kids by HC, HCMAB = Mommy And Baby, khác = chưa rõ", () => {
    expect(pageCuaCampaign("KBHC - AI - CANXI - NOLIMIT - 12/8")).toBe("Kids by HC");
    expect(pageCuaCampaign("hcmab - MESS - D3K2")).toBe("Mommy And Baby");
    expect(pageCuaCampaign("KJM - AI - SUA")).toBeNull();
  });
  it("cộng chi tiêu theo page, làm tròn", () => {
    expect(chiMetaTheoPage([
      { campaignName: "KBHC - A", spend: 100.4 },
      { campaignName: "KBHC - B", spend: 50.2 },
      { campaignName: "HCMAB - C", spend: 300 },
      { campaignName: "Camp tay", spend: 7 },
    ])).toEqual({ "Kids by HC": 151, "Mommy And Baby": 300, "": 7 });
  });
});

describe("page của khoản nhập tay", () => {
  it("Quảng cáo Web chưa chọn page → Website; còn lại theo cột page", () => {
    expect(pageCuaDong({ loai: "ads_web", nguonPage: null })).toBe("Website");
    expect(pageCuaDong({ loai: "ads_meta", nguonPage: "Hương Chất Kids" })).toBe("Hương Chất Kids");
    expect(pageCuaDong({ loai: "tien_nha", nguonPage: null })).toBeNull();
  });
  it("bảng chéo: Kids và Mommy tách cột; cột 'cũ' chỉ hiện khi sổ còn khoản Kids - Mommy", () => {
    const rows = [
      { loai: "ads_meta", soTien: 100, nguonPage: "Hương Chất Kids" },
      { loai: "ads_meta", soTien: 300, nguonPage: "Mommy And Baby" },
      { loai: "ads_meta", soTien: 20, nguonPage: "Kids by HC" },
      { loai: "ads_meta", soTien: 50, nguonPage: null },
      { loai: "ads_web", soTien: 70, nguonPage: null },
    ];
    const b = bangLoaiPage(rows);
    expect(b.cot).toEqual(["Hương Chất Kids", "Mommy And Baby", "Kids by HC", "Website", null]);
    expect(b.dong.map((d) => [d.loai, d.theoPage, d.tong])).toEqual([
      ["ads_meta", [100, 300, 20, 0, 50], 470],
      ["ads_web", [0, 0, 0, 70, 0], 70],
    ]);
    const coCu = bangLoaiPage([...rows, { loai: "ads_meta", soTien: 9, nguonPage: "Kids - Mommy" }]);
    expect(coCu.cot).toContain("Kids - Mommy");
    expect(coCu.dong[0].tong).toBe(479);
    expect(tongTheoLoai(rows)).toEqual({ ads_meta: 470, ads_web: 70 });
  });
  it("nhãn page cũ và luật chọn page", () => {
    expect(nhanPage("Kids - Mommy")).toBe("Kids + Mommy (cũ)");
    expect(nhanPage(null)).toBe("Chung");
    expect(pageHopLe("ads_meta", "Mommy And Baby")).toBe(true);
    expect(pageHopLe("ads_meta", "Kids - Mommy")).toBe(false);
    expect(pageHopLe("ads_meta", "Website")).toBe(false);
    expect(pageHopLe("ads_web", "Website")).toBe(true);
    expect(pageHopLe("kol", "")).toBe(true);
  });
});
