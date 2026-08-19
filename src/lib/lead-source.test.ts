import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  importedOnlyCond,
  importedOnlyFilter,
  isLandingMeta,
  isNhanhImportedMeta,
  landingOnlyCond,
  landingOnlyFilter,
  landingOnlyRaw,
  LANDING_ONLY_NOTE,
  sumImported,
  sumLanding,
} from "@/lib/lead-source";
import { sql, type SQL } from "drizzle-orm";

/**
 * Bốn dạng `source_meta` CÓ THẬT trên prod (đếm ngày 05/08/2026) — đây là toàn bộ tập
 * giá trị mà điều kiện lọc phải phân loại đúng.
 */
const WEBHOOK = { fbclid: "abc", utm_source: "fb" }; // 272 lead, không cờ imported
const SHEET = { imported: true, import_source: "sheet", fbclid: "abc" }; // 135 lead
const NHANH = { imported: true, nhanh_import: true, nhanh_order_id: "514" }; // 4.152 lead
const RONG = {}; // cờ rỗng — lead cũ/thủ công, không có gì trong source_meta

describe("phân loại nguồn lead", () => {
  it("webhook thuần (không cờ imported) = lead landing", () => {
    expect(isLandingMeta(WEBHOOK)).toBe(true);
    expect(isNhanhImportedMeta(WEBHOOK)).toBe(false);
  });

  it("nạp CSV Sheet cũ (imported + import_source=sheet) = lead landing, KHÔNG phải khách cũ", () => {
    // Đây là lỗi đã sửa 05/08/2026: 135 lead quảng cáo thật (131 còn fbclid/campaign_id)
    // từng bị cờ `imported` gạt khỏi cột "Lead nhận", biểu đồ và tỉ lệ chốt.
    expect(isLandingMeta(SHEET)).toBe(true);
    expect(isNhanhImportedMeta(SHEET)).toBe(false);
  });

  it("kéo đơn từ Nhanh (imported, không import_source) = khách cũ, phải loại", () => {
    expect(isNhanhImportedMeta(NHANH)).toBe(true);
    expect(isLandingMeta(NHANH)).toBe(false);
    // Bản đồng bộ (`nhanh-sync.ts`) gắn cờ khác nhưng cùng bản chất.
    expect(isNhanhImportedMeta({ imported: true, nhanh_sync: true })).toBe(true);
  });

  it("cờ rỗng / thiếu source_meta = lead landing", () => {
    expect(isLandingMeta(RONG)).toBe(true);
    expect(isLandingMeta(null)).toBe(true);
    expect(isLandingMeta(undefined)).toBe(true);
  });

  it("landing và khách cũ là PHẦN BÙ của nhau — không lead nào rơi ra ngoài hoặc bị đếm đôi", () => {
    for (const meta of [WEBHOOK, SHEET, NHANH, RONG]) {
      expect(isLandingMeta(meta)).toBe(!isNhanhImportedMeta(meta));
    }
  });
});

/**
 * Điều kiện chạy thật là SQL, không phải hàm TS ở trên — nên phải soi chuỗi SQL sinh ra.
 * Nếu ai đó lại rút gọn về mỗi cờ `imported` thì các test này gãy ngay.
 */
const render = (q: SQL) => new PgDialect().sqlToQuery(q).sql;

describe("SQL lọc nguồn lead", () => {
  it("landingOnlyCond GIỮ nhánh Sheet (đừng rút gọn còn mỗi cờ imported)", () => {
    const s = render(landingOnlyCond());
    expect(s).toContain("->>'imported'");
    expect(s).toContain("->>'import_source' = 'sheet'");
    expect(s).toContain(" or ");
    // Có `or` bên trong ⇒ bắt buộc bọc ngoặc, không thì `and` bên ngoài bẻ nghĩa.
    expect(s.startsWith("(")).toBe(true);
    expect(s.endsWith(")")).toBe(true);
  });

  it("importedOnlyCond loại đúng nhánh Sheet ra khỏi khách cũ", () => {
    const s = render(importedOnlyCond());
    expect(s).toContain("->>'imported','') = 'true'");
    expect(s).toContain("->>'import_source','') <> 'sheet'");
    expect(s).toContain(" and ");
  });

  it("landingOnlyRaw (bản có alias) nói CÙNG một luật với landingOnlyCond", () => {
    const s = render(landingOnlyRaw("l"));
    expect(s).toBe(
      "(coalesce(l.source_meta->>'imported','') <> 'true' or l.source_meta->>'import_source' = 'sheet')",
    );
  });

  it("mọi filter/sum đều dựng từ đúng 2 điều kiện gốc", () => {
    const landing = render(landingOnlyCond());
    const imported = render(importedOnlyCond());
    const money = sql`1`;
    expect(render(landingOnlyFilter())).toContain(landing);
    expect(render(sumLanding(money))).toContain(landing);
    expect(render(importedOnlyFilter())).toContain(imported);
    expect(render(sumImported(money))).toContain(imported);
  });

  it("chú thích dưới bảng nói rõ Sheet KHÔNG bị loại", () => {
    expect(LANDING_ONLY_NOTE).toContain("Sheet");
    expect(LANDING_ONLY_NOTE).toContain("NHẬP TỪ NHANH");
  });
});
