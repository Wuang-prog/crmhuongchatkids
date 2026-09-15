import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { leads } from "@/db/schema";

/**
 * LEAD LANDING vs ĐƠN KHÁCH CŨ NHẬP TỪ NHANH — một chỗ duy nhất định nghĩa, vì trộn hai
 * loại này vào cùng một TỈ LỆ CHỐT là đọc ra kết luận NGƯỢC.
 *
 * ⚠️ BẪY ĐÃ DÍNH RỒI, ĐỪNG DÍNH LẠI: cờ `source_meta.imported = true` KHÔNG có nghĩa là
 * "khách tự mua". Nó gộp HAI loại nhập hoàn toàn khác nhau — phải nhìn thêm
 * `import_source`:
 *
 *   1. `imported: true` + `import_source: "sheet"` → **LEAD QUẢNG CÁO THẬT**.
 *      Nạp CSV Sheet cũ lúc bàn giao (`import-map.ts`). Đây chính là lead landing thời
 *      công ty còn ghi tay vào Google Sheet, chưa nối webhook. Số prod 05/08/2026: 135
 *      lead (14/07–20/07), **131/135 còn nguyên `fbclid`/`campaign_id`/`utm_source`/
 *      `ad_id`** — tiền quảng cáo thật, telesale gọi thật. PHẢI tính vào "Lead nhận",
 *      biểu đồ và tỉ lệ chốt. (Trước 05/08/2026 nhóm này bị loại nhầm → báo cáo hụt 135
 *      lead và tháng 07/26 nhìn như chỉ có 67 lead landing.)
 *
 *   2. `imported: true` KHÔNG có `import_source` (kèm `nhanh_import`/`nhanh_sync`) →
 *      **ĐƠN KHÁCH CŨ**. Kéo đơn Thành công từ Nhanh (`nhanh-import-success.ts`,
 *      `nhanh-sync.ts`). Số prod 05/08/2026: 4.152 lead (24/07–05/08). Khách TỰ đặt
 *      hàng, KHÔNG qua telesale, không tốn tiền ads. ĐÂY mới là nhóm phải loại.
 *
 *   3. Không có cờ `imported` → lead webhook từ landing (272 lead). Landing, đương nhiên.
 *
 * ⇒ Ranh giới đúng là **"có phải đơn nhập từ Nhanh không"**, KHÔNG phải "có cờ imported":
 *   landing  = `imported <> 'true'` HOẶC `import_source = 'sheet'`   (272 + 135 = 407)
 *   khách cũ = `imported  = 'true'` VÀ  `import_source <> 'sheet'`   (4.152)
 * Hai vế là phần bù CHÍNH XÁC của nhau nên landing + khách cũ luôn = tổng, không hụt lead.
 *
 * Vì sao phải loại nhóm 2 khỏi tỉ lệ chốt: chúng vào CRM đã ở trạng thái chốt/lên đơn →
 * "tỉ lệ chốt" của chúng ≈ 100% và KHÔNG ai gọi chúng cả. Trộn vào bảng tốc độ gọi thì
 * nhóm "chưa ai đụng tới" ăn trọn đám này và hiện 49% chốt, cao hơn nhóm gọi nhanh →
 * người đọc kết luận "gọi chậm chốt tốt hơn". Sai hoàn toàn: sau khi lọc, nhóm chưa ai
 * đụng tới chốt 0%.
 *
 * TIỀN thì KHÔNG lọc — đơn nhập từ Nhanh là doanh thu thật, vẫn phải cộng vào doanh số.
 * Chỉ TỈ LỆ (chốt / lead nhận) mới cần cùng một mẫu số.
 */

/** `import_source` của đợt nạp CSV Sheet cũ — nhóm này LÀ lead landing, không phải khách cũ. */
export const SHEET_IMPORT_SOURCE = "sheet";

/**
 * Bản TS của đúng luật trên, cho chỗ đã cầm sẵn `source_meta` (và cho test).
 * `true` = đơn khách cũ NHẬP TỪ NHANH → loại khỏi lead nhận / tỉ lệ chốt.
 */
export function isNhanhImportedMeta(meta: unknown): boolean {
  if (!meta || typeof meta !== "object") return false;
  const m = meta as Record<string, unknown>;
  if (String(m.imported ?? "") !== "true") return false;
  return String(m.import_source ?? "") !== SHEET_IMPORT_SOURCE;
}

/** Phần bù của `isNhanhImportedMeta`: lead landing (webhook HOẶC nạp từ Sheet cũ). */
/** Số Pancake bắt từ hội thoại page → CRM tự tạo (15/09/2026). KHÔNG phải lead landing. */
export function isInboxMeta(meta: unknown): boolean {
  if (!meta || typeof meta !== "object") return false;
  return String((meta as Record<string, unknown>).tu_hop_thu ?? "") === "true";
}

export function isLandingMeta(meta: unknown): boolean {
  return !isNhanhImportedMeta(meta) && !isInboxMeta(meta);
}

/**
 * Chỉ lead LANDING = KHÔNG phải đơn nhập từ Nhanh. Gồm lead webhook VÀ lead Sheet cũ
 * (`import_source = 'sheet'`) — đó là lead quảng cáo thật, xem khối chú thích đầu file.
 * Dùng khi query bảng `leads` KHÔNG alias.
 *
 * Bọc trong ngoặc: điều kiện có `or` nên thiếu ngoặc là bị `and` bên ngoài bẻ nghĩa.
 */
/**
 * 15/09/2026: loại thêm SỐ TỪ HỘP THƯ (`tu_hop_thu`). Hàng nghìn số page chat đổ về mà lọt
 * vào đây thì "lead tháng", CPL, tỉ lệ chốt của camp landing loạn (dashboard đã hiện 1/61 vì
 * cộng 59 số page). Hệ quả: landing + nhập Nhanh KHÔNG còn bằng tổng — phần dư là số page.
 */
export function landingOnlyCond(): SQL {
  return sql`((coalesce(${leads.sourceMeta}->>'imported','') <> 'true' or ${leads.sourceMeta}->>'import_source' = 'sheet') and coalesce(${leads.sourceMeta}->>'tu_hop_thu','') <> 'true')`;
}

/**
 * Mặt còn lại (phần bù CHÍNH XÁC) của `landingOnlyCond`: chỉ đơn khách cũ NHẬP TỪ NHANH.
 * Dùng để TÁCH khối "Đơn khách cũ (nhập từ Nhanh)" ra khỏi lead landing mà không làm mất
 * tiền — landing + khách cũ luôn cộng lại đúng bằng tổng.
 */
export function importedOnlyCond(): SQL {
  return sql`(coalesce(${leads.sourceMeta}->>'imported','') = 'true' and coalesce(${leads.sourceMeta}->>'import_source','') <> 'sheet')`;
}

/** Đếm có điều kiện "là lead landing" — cho `count(*) filter (...)` trong 1 query. */
export function landingOnlyFilter(): SQL<number> {
  return sql<number>`count(*) filter (where ${landingOnlyCond()})::int`;
}

/** Đếm đơn khách cũ nhập từ Nhanh trong cùng một query (cặp với `landingOnlyFilter`). */
export function importedOnlyFilter(): SQL<number> {
  return sql<number>`count(*) filter (where ${importedOnlyCond()})::int`;
}

/** Tổng tiền của RIÊNG lead landing / đơn nhập từ Nhanh — tách nguồn, không cắt tổng. */
export function sumLanding(expr: SQL): SQL<number> {
  return sql<number>`coalesce(sum(${expr}) filter (where ${landingOnlyCond()}), 0)::bigint`;
}

export function sumImported(expr: SQL): SQL<number> {
  return sql<number>`coalesce(sum(${expr}) filter (where ${importedOnlyCond()}), 0)::bigint`;
}

/**
 * Cùng điều kiện nhưng cho SQL THÔ có ALIAS bảng (vd `from leads l`). Không dùng
 * `${leads.sourceMeta}` được vì Drizzle render ra `"leads"."source_meta"`, mà Postgres
 * cấm gọi tên bảng gốc sau khi đã đặt alias.
 * `alias` luôn là hằng do chính code truyền vào (không đến từ người dùng).
 */
export function landingOnlyRaw(alias: string): SQL {
  return sql.raw(
    `(coalesce(${alias}.source_meta->>'imported','') <> 'true' or ${alias}.source_meta->>'import_source' = 'sheet')`,
  );
}

/** Câu chú thích dùng chung dưới các bảng đã lọc — nói rõ số này tính trên tập nào. */
export const LANDING_ONLY_NOTE =
  "Chỉ tính lead từ landing — gồm cả lead nạp từ CSV Sheet cũ vì đó cũng là lead quảng cáo thật (có fbclid/campaign_id). Chỉ loại đơn khách cũ NHẬP TỪ NHANH: khách tự mua, không qua telesale, để lẫn vào sẽ thổi phồng tỉ lệ chốt của nhóm không ai gọi.";
