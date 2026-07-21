import "server-only";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { leads, shippingOrders } from "@/db/schema";
import { listNhanhOrders, mapNhanhStatus, isNhanhMock } from "@/lib/nhanh";

/** Chuẩn hoá SĐT VN về dạng 0xxxxxxxxx để khớp (84.. -> 0.., bỏ ký tự lạ). */
function normPhone(raw: string | null | undefined): string {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("84")) d = "0" + d.slice(2);
  else if (!d.startsWith("0")) d = "0" + d;
  return d;
}

/** "YYYY-MM-DD" theo giờ VN cho 1 Date. */
function vnDateStr(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** "YYYY-MM-DD [HH:mm:ss]" (giờ VN, naive) -> Date UTC (gắn offset +07:00). */
function parseVn(s: string | null | undefined, endOfDay = false): Date | null {
  if (!s) return null;
  const t = s.trim();
  if (!t) return null;
  const iso = t.includes(":")
    ? t.replace(" ", "T")
    : `${t}T${endOfDay ? "23:59:59" : "00:00:00"}`;
  const d = new Date(`${iso}+07:00`);
  return isNaN(d.getTime()) ? null : d;
}

/** Cộng n ngày cho chuỗi "YYYY-MM-DD" (tính ở UTC giữa ngày, an toàn tz). */
function addDaysStr(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type SyncResult = {
  ok: boolean;
  reason?: string;
  scanned: number;
  matched: number;
  inserted: number;
  updated: number;
  windows: number;
};

/**
 * Đồng bộ đơn Nhanh -> khớp SĐT lead CRM -> upsert vào shipping_orders (đối soát COD).
 * - Phạm vi: TỪ ngày lead CRM cũ nhất -> nay (yêu cầu "không chỉ từ hiện tại").
 * - MỌI trạng thái (không lọc) — hiện đủ để đối soát.
 * - Dedup theo nhanhOrderId: đã có -> UPDATE (trạng thái/COD/raw), chưa có -> INSERT.
 *   KHÔNG đụng cod_paid (đối soát tiền vẫn nhập tay).
 * - COD = calcTotalMoney − cọc − CK − credit (số cần thu khi giao).
 */
export async function syncNhanhOrders(): Promise<SyncResult> {
  const base: SyncResult = {
    ok: false,
    scanned: 0,
    matched: 0,
    inserted: 0,
    updated: 0,
    windows: 0,
  };
  if (isNhanhMock()) return { ...base, reason: "nhanh_not_configured" };

  // 1) Bản đồ SĐT -> lead (mới nhất theo phone) + ngày lead cũ nhất
  const allLeads = await db
    .select({
      id: leads.id,
      projectId: leads.projectId,
      phone: leads.phone,
      createdAt: leads.createdAt,
    })
    .from(leads)
    .orderBy(desc(leads.createdAt));
  if (allLeads.length === 0) return { ...base, ok: true, reason: "no_leads" };

  const phoneMap = new Map<string, { leadId: number; projectId: number }>();
  let oldest = allLeads[0].createdAt;
  for (const l of allLeads) {
    if (l.createdAt < oldest) oldest = l.createdAt;
    const p = normPhone(l.phone);
    if (p && !phoneMap.has(p)) {
      phoneMap.set(p, { leadId: l.id, projectId: l.projectId }); // desc → phần tử đầu = mới nhất
    }
  }

  const startStr = vnDateStr(oldest);
  const endStr = vnDateStr(new Date());

  // 2) Quét theo cửa sổ ≤10 ngày, gom đơn KHỚP SĐT
  type Matched = {
    order: Awaited<ReturnType<typeof listNhanhOrders>>["orders"][number];
    leadId: number;
    projectId: number;
  };
  const matched = new Map<string, Matched>(); // key = nhanhOrderId (dedup trong lượt)
  let scanned = 0;
  let windows = 0;
  let cursor = startStr;
  const MAX_WINDOWS = 60; // chặn runaway (≈ 600 ngày)
  const MAX_PAGES = 40;

  while (cursor <= endStr && windows < MAX_WINDOWS) {
    const winEnd = addDaysStr(cursor, 9) > endStr ? endStr : addDaysStr(cursor, 9);
    windows++;
    let page = 1;
    let totalPages = 1;
    do {
      const { orders, totalPages: tp } = await listNhanhOrders(cursor, winEnd, page, 100);
      totalPages = tp;
      for (const o of orders) {
        scanned++;
        const hit = phoneMap.get(normPhone(o.customerMobile));
        if (hit && o.id) matched.set(o.id, { order: o, ...hit });
      }
      page++;
    } while (page <= totalPages && page <= MAX_PAGES);
    cursor = addDaysStr(winEnd, 1);
  }

  if (matched.size === 0)
    return { ...base, ok: true, scanned, windows, reason: "no_match" };

  // 3) Upsert thủ công (không có unique constraint) — nạp bản ghi đã có theo nhanhOrderId
  const ids = [...matched.keys()];
  const existing = await db
    .select({ id: shippingOrders.id, nhanhOrderId: shippingOrders.nhanhOrderId })
    .from(shippingOrders)
    .where(inArray(shippingOrders.nhanhOrderId, ids));
  const existMap = new Map(existing.map((e) => [e.nhanhOrderId!, e.id]));

  let inserted = 0;
  let updated = 0;
  for (const { order: o, leadId, projectId } of matched.values()) {
    const cod = Math.max(
      0,
      o.calcTotalMoney - o.moneyDeposit - o.moneyTransfer - o.creditAmount,
    );
    const status = mapNhanhStatus(o.statusCode || o.statusName);
    const note = [o.statusName || "—", o.saleName || "—", o.trafficSourceName || "—"]
      .join(" · ");
    const createdAt = parseVn(o.createdDateTime) ?? new Date();
    const shippedAt = status === "da_giao" ? parseVn(o.deliveryDate, true) : null;
    const common = {
      leadId,
      projectId,
      carrier: o.carrierName,
      status,
      codAmount: cod,
      customerName: o.customerName || "—",
      customerMobile: o.customerMobile || "—",
      customerAddress: o.customerAddress,
      note,
      isMock: false,
      rawResponse: o.raw as object,
      updatedAt: new Date(),
    };
    const existingId = existMap.get(o.id);
    if (existingId) {
      // Đã có (đơn CRM tự lên HOẶC lần sync trước) → cập nhật trạng thái/COD/raw.
      // KHÔNG đụng cod_paid/cod_paid_by (giữ đối soát nhập tay).
      await db
        .update(shippingOrders)
        .set({ status, codAmount: cod, note, carrier: o.carrierName, rawResponse: o.raw as object, updatedAt: new Date() })
        .where(eq(shippingOrders.id, existingId));
      updated++;
    } else {
      await db.insert(shippingOrders).values({
        ...common,
        nhanhOrderId: o.id,
        createdBy: null, // null = đồng bộ từ Nhanh (phân biệt đơn CRM tự lên)
        createdAt, // ngày tạo đơn THẬT trên Nhanh (để lọc kỳ đối soát đúng)
        shippedAt,
      });
      inserted++;
    }
  }

  return { ok: true, scanned, matched: matched.size, inserted, updated, windows };
}
