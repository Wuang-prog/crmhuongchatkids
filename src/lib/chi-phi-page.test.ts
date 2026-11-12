import { describe, expect, it } from "vitest";
import { bangLoaiPage, chiMetaTheoPage, pageCuaCampaign, pageCuaDong, tongTheoLoai } from "@/lib/chi-phi-page";

describe("page của campaign Meta theo tiền tố tên", () => {
  it("KBHC = Kids, HCMAB = Mommy, khác = chưa rõ", () => {
    expect(pageCuaCampaign("KBHC - AI - CANXI - NOLIMIT - 12/8")).toBe("Kids by HC");
    expect(pageCuaCampaign("hcmab - MESS - D3K2")).toBe("Kids - Mommy");
    expect(pageCuaCampaign("KJM - AI - SUA")).toBeNull();
  });
  it("cộng chi tiêu theo page, làm tròn", () => {
    expect(chiMetaTheoPage([
      { campaignName: "KBHC - A", spend: 100.4 },
      { campaignName: "KBHC - B", spend: 50.2 },
      { campaignName: "HCMAB - C", spend: 300 },
      { campaignName: "Camp tay", spend: 7 },
    ])).toEqual({ "Kids by HC": 151, "Kids - Mommy": 300, "": 7 });
  });
});

describe("page của khoản nhập tay", () => {
  it("Quảng cáo Web chưa chọn page → Website; còn lại theo cột page", () => {
    expect(pageCuaDong({ loai: "ads_web", nguonPage: null })).toBe("Website");
    expect(pageCuaDong({ loai: "ads_meta", nguonPage: "Kids - Mommy" })).toBe("Kids - Mommy");
    expect(pageCuaDong({ loai: "tien_nha", nguonPage: null })).toBeNull();
  });
  it("bảng chéo loại × page + cộng theo loại", () => {
    const rows = [
      { loai: "ads_meta", soTien: 100, nguonPage: "Kids by HC" },
      { loai: "ads_meta", soTien: 300, nguonPage: "Kids - Mommy" },
      { loai: "ads_meta", soTien: 50, nguonPage: null },
      { loai: "ads_web", soTien: 70, nguonPage: null },
    ];
    expect(bangLoaiPage(rows).map((d) => [d.loai, d.theoPage, d.tong])).toEqual([
      ["ads_meta", [100, 300, 0, 50], 450],
      ["ads_web", [0, 0, 70, 0], 70],
    ]);
    expect(tongTheoLoai(rows)).toEqual({ ads_meta: 450, ads_web: 70 });
  });
});
