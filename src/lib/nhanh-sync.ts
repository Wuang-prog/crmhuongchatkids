import "server-only";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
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
export async function syncNhanhOrders(
  scopeProjectId?: number,
): Promise<SyncResult> {
  const base: SyncResult = {
    ok: false,
    scanned: 0,
    matched: 0,
    inserted: 0,
    updated: 0,
    windows: 0,
  };
  if (isNhanhMock()) return { ...base, reason: "nhanh_not_configured" };

  // 1) Bản đồ SĐT -> lead (mới nhất theo phone) + ngày lead cũ nhất.
  //    scopeProjectId: chỉ khớp lead của project đang chọn (đúng dữ liệu /reconcile hiển
  //    thị) → không ghi shipping_orders cho project khác + tránh khớp nhầm SĐT trùng ở
  //    project khác. Bỏ trống = toàn hệ (admin dọn tổng).
  const allLeads = await db
    .select({
      id: leads.id,
      projectId: leads.projectId,
      phone: leads.phone,
      createdAt: leads.createdAt,
    })
    .from(leads)
    .where(scopeProjectId ? eq(leads.projectId, scopeProjectId) : undefined)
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

  // 3) Upsert thủ công (không có unique constraint trên nhanh_order_id). Bọc TRANSACTION
  //    + advisory lock cấp giao dịch để TUẦN TỰ HÓA nhiều lần sync chạy chồng nhau: nếu
  //    hai sync cùng thấy existMap rỗng cho 1 đơn mới, cả hai sẽ INSERT → /reconcile cộng
  //    COD HAI LẦN. Có lock, sync thứ 2 chờ sync thứ 1 commit, đọc lại existMap (đã thấy
  //    row vừa chèn) → UPDATE thay vì INSERT. existMap PHẢI đọc trong tx (sau lock).
  const ids = [...matched.keys()];
  let inserted = 0;
  let updated = 0;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(732001)`);
    const existing = await tx
      .select({
        id: shippingOrders.id,
        nhanhOrderId: shippingOrders.nhanhOrderId,
        createdBy: shippingOrders.createdBy,
      })
      .from(shippingOrders)
      .where(inArray(shippingOrders.nhanhOrderId, ids));
    const existMap = new Map(existing.map((e) => [e.nhanhOrderId!, e]));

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
      const found = existMap.get(o.id);
      if (found) {
        // KHÔNG ghi đè codAmount của đơn do CRM tự lên (createdBy != null): CRM tính COD
        // theo công thức riêng CÓ phí ship (goods+ship−cọc), còn công thức sync ở đây
        // KHÁC (chưa chắc calcTotalMoney gồm ship) → ghi đè sẽ lệch tiền âm thầm. Đơn do
        // sync tạo (createdBy = null) thì cập nhật cả codAmount như cũ.
        await tx
          .update(shippingOrders)
          .set({
            status,
            note,
            carrier: o.carrierName,
            rawResponse: o.raw as object,
            updatedAt: new Date(),
            ...(found.createdBy === null ? { codAmount: cod } : {}),
          })
          .where(eq(shippingOrders.id, found.id));
        updated++;
      } else {
        await tx.insert(shippingOrders).values({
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
          nhanhOrderId: o.id,
          createdBy: null, // null = đồng bộ từ Nhanh (phân biệt đơn CRM tự lên)
          createdAt, // ngày tạo đơn THẬT trên Nhanh (để lọc kỳ đối soát đúng)
          shippedAt,
        });
        inserted++;
      }

      // Đơn ĐÃ GIAO qua đồng bộ (không qua webhook) → set leads.delivered_at để lead
      // vào ĐÚNG hàng chờ chăm resale (trước đây chỉ webhook/COD/tay set → đơn chỉ giao
      // qua nút "Đồng bộ" khiến lead kẹt "chờ giao" vĩnh viễn). CHỈ set khi đang null
      // (WHERE isNull) → không đè mốc giao đã có từ webhook.
      if (status === "da_giao") {
        await tx
          .update(leads)
          .set({ deliveredAt: shippedAt ?? new Date(), updatedAt: new Date() })
          .where(and(eq(leads.id, leadId), isNull(leads.deliveredAt)));
      }
    }
  });

  return { ok: true, scanned, matched: matched.size, inserted, updated, windows };
}
