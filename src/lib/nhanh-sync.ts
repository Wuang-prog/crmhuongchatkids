import "server-only";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, shippingOrders } from "@/db/schema";
import {
  listNhanhOrders,
  mapNhanhStatus,
  isNhanhMock,
  isNhanhV3Configured,
  postV3,
} from "@/lib/nhanh";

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

/** Tiền v3 theo mã đơn Nhanh (nguồn COD MỚI). businessPayment/status = "tiền thực về
 *  shop" — LƯU cho N5, CHƯA nối tổng nào. Trả Map<nhanhOrderId, ...>. Lỗi → Map rỗng
 *  (sync tự lùi về COD tính kiểu v2, không chặn đối soát). */
type V3Money = {
  codAmount: number;
  businessPayment: number;
  businessPaymentStatus: number;
  status: number;
};
async function listNhanhOrdersV3Money(
  fromStr: string,
  toStr: string,
): Promise<Map<string, V3Money>> {
  const map = new Map<string, V3Money>();
  if (!isNhanhV3Configured()) return map;
  const fromTs = (s: string) =>
    Math.floor(new Date(`${s}T00:00:00+07:00`).getTime() / 1000);
  const toTs = (s: string) =>
    Math.floor(new Date(`${s}T23:59:59+07:00`).getTime() / 1000);
  try {
    // v3 cửa sổ ≤31 ngày, phân trang CURSOR (paginator.next) — khác v2 (page số, 10 ngày).
    let curFrom = fromStr;
    let win = 0;
    while (curFrom <= toStr && win < 40) {
      win++;
      const winTo = addDaysStr(curFrom, 30) > toStr ? toStr : addDaysStr(curFrom, 30);
      let next: unknown = null;
      let page = 0;
      do {
        const j = (await postV3("/order/list", {
          filters: { createdAtFrom: fromTs(curFrom), createdAtTo: toTs(winTo) },
          paginator: { size: 100, ...(next ? { next } : {}) },
        })) as {
          code?: number;
          paginator?: { next?: unknown };
          data?: Array<{
            info?: { id?: number; status?: number };
            payment?: Record<string, number>;
          }>;
        } | null;
        if (!j || j.code !== 1) break;
        for (const o of j.data ?? []) {
          const id = o.info?.id;
          if (id == null) continue;
          const p = o.payment ?? {};
          map.set(String(id), {
            codAmount: Number(p.codAmount ?? 0),
            businessPayment: Number(p.businessPayment ?? 0),
            businessPaymentStatus: Number(p.businessPaymentStatus ?? 0),
            status: Number(o.info?.status ?? 0),
          });
        }
        next = j.paginator?.next ?? null;
        page++;
      } while (next && page < 100);
      curFrom = addDaysStr(winTo, 1);
    }
  } catch (e) {
    console.error("[nhanh] listNhanhOrdersV3Money lỗi — lượt này bỏ đối chiếu v3:", e);
  }
  return map;
}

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

  // NGUỒN COD MỚI (v3 payment.codAmount) — kéo theo mã đơn, CHẠY SONG SONG với cách tính
  // cũ (v2) để log đối chiếu ≥5 ngày rồi mới gỡ nhánh v2. Lỗi/thiếu token → Map rỗng →
  // tự lùi về COD tính kiểu v2 (không chặn đối soát).
  const v3Money = await listNhanhOrdersV3Money(startStr, endStr);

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
      const status = mapNhanhStatus(o.statusCode || o.statusName);
      // COD cũ (v2, GIỮ để đối chiếu — CHƯA xóa) vs NGUỒN MỚI (v3 payment.codAmount).
      const codV2 = Math.max(
        0,
        o.calcTotalMoney - o.moneyDeposit - o.moneyTransfer - o.creditAmount,
      );
      const v3 = v3Money.get(o.id);
      const cod = v3 ? v3.codAmount : codV2; // nguồn MỚI = v3; thiếu v3 → lùi v2
      // Log cạnh nhau + ALERT nếu lệch ở đơn ĐANG TÍNH TIỀN. Bỏ qua hoàn/hủy: v3 để COD=0
      // cho đơn hoàn là ĐÚNG, v2 giữ số gốc → lệch đó vô hại (đơn hoàn không vào tổng /reconcile).
      if (v3) {
        const lech = codV2 - v3.codAmount;
        const active =
          status === "da_giao" ||
          status === "dang_giao" ||
          status === "da_xac_nhan" ||
          status === "cho_xac_nhan";
        const line = `[cod-compare] order=${o.id} status=${status} cod_v2=${codV2} cod_v3=${v3.codAmount} lech=${lech} bizPay=${v3.businessPayment} bizStatus=${v3.businessPaymentStatus}`;
        if (lech !== 0 && active)
          console.warn(`⚠️ ${line} ← LỆCH ở đơn active — kiểm tra trước khi gỡ nhánh v2!`);
        else console.info(line);
      } else {
        console.info(
          `[cod-compare] order=${o.id} status=${status} cod_v2=${codV2} cod_v3=(không thấy trong v3) → dùng v2`,
        );
      }
      const note = [o.statusName || "—", o.saleName || "—", o.trafficSourceName || "—"]
        .join(" · ");
      const createdAt = parseVn(o.createdDateTime) ?? new Date();
      const shippedAt = status === "da_giao" ? parseVn(o.deliveryDate, true) : null;
      // rawResponse LƯU thêm tiền v3 (businessPayment/status = "tiền thực về shop") cho N5 —
      // CHƯA nối vào tổng nào; chỉ đọc + lưu.
      const rawWithV3 = { ...(o.raw as object), _v3: v3 ?? null };
      const found = existMap.get(o.id);
      if (found) {
        // KHÔNG ghi đè codAmount của đơn do CRM tự lên (createdBy != null): CRM tính COD
        // theo công thức riêng CÓ phí ship (goods+ship−cọc). Đơn do sync tạo (createdBy =
        // null) cập nhật codAmount theo nguồn v3 như trên.
        await tx
          .update(shippingOrders)
          .set({
            status,
            note,
            carrier: o.carrierName,
            rawResponse: rawWithV3,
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
          rawResponse: rawWithV3,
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
