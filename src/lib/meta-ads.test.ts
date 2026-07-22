import { describe, it, expect } from "vitest";
import { resolveTermsToCampaignIds, type CampaignRef } from "./meta-ads";

// Mẫu tên campaign THẬT của tài khoản (theo ảnh chủ gửi).
const CAMPAIGNS: CampaignRef[] = [
  { id: "1001", name: "HCMAB - CD - NOLIMIT - 17/7" },
  { id: "1002", name: "HCMAB - CD - CANXI - NOLIMIT - 18/7" },
  { id: "1003", name: "HCMAB - CD - D3K2 - NOLIMIT - 18/7" },
  { id: "1004", name: "HCMAB - CD - D3K2 - NOLIMIT - 23/7" },
  { id: "1005", name: "HCMAB - CD - CANXI - NOLIMIT - 23/7" },
  { id: "2001", name: "HC3DO - CD - CANXI - 25/7" },
];

describe("resolveTermsToCampaignIds — map từ khóa → campaign", () => {
  it("từ khóa 'HCMAB' khớp mọi camp HCMAB (5), KHÔNG dính HC3DO", () => {
    const { ids, matchByTerm } = resolveTermsToCampaignIds(["HCMAB"], CAMPAIGNS);
    expect(ids.sort()).toEqual(["1001", "1002", "1003", "1004", "1005"]);
    expect(matchByTerm["HCMAB"]).toBe(5);
  });

  it("từ khóa 'CANXI' khớp mọi camp CANXI (cả HCMAB lẫn HC3DO = 3)", () => {
    const { ids } = resolveTermsToCampaignIds(["CANXI"], CAMPAIGNS);
    expect(ids.sort()).toEqual(["1002", "1005", "2001"]);
  });

  it("KHÔNG dấu + không phân biệt hoa/thường: 'canxi' vẫn khớp 'CANXI'", () => {
    const { ids } = resolveTermsToCampaignIds(["canxi"], CAMPAIGNS);
    expect(ids).toContain("1002");
  });

  it("token toàn số ≥5 chữ số → dùng THẲNG làm campaign_id (tương thích cũ)", () => {
    const { ids, matchByTerm } = resolveTermsToCampaignIds(
      ["120247451485330634"],
      CAMPAIGNS,
    );
    expect(ids).toEqual(["120247451485330634"]);
    expect(matchByTerm["120247451485330634"]).toBe(1);
  });

  it("nhiều từ khóa gộp + DEDUP (D3K2 + CANXI không trùng)", () => {
    const { ids } = resolveTermsToCampaignIds(["D3K2", "CANXI"], CAMPAIGNS);
    expect(ids.sort()).toEqual(["1002", "1003", "1004", "1005", "2001"]);
  });

  it("từ khóa khớp cụm dài 'HCMAB - CD - D3K2' → chỉ 2 camp D3K2 HCMAB", () => {
    const { ids } = resolveTermsToCampaignIds(["HCMAB - CD - D3K2"], CAMPAIGNS);
    expect(ids.sort()).toEqual(["1003", "1004"]);
  });

  it("từ khóa không khớp gì → 0, không lẫn sang camp khác", () => {
    const { ids, matchByTerm } = resolveTermsToCampaignIds(["MENVI"], CAMPAIGNS);
    expect(ids).toEqual([]);
    expect(matchByTerm["MENVI"]).toBe(0);
  });
});
