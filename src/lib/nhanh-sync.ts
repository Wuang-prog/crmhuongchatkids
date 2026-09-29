import "server-only";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, shippingOrders } from "@/db/schema";
import { wholesalePhoneSet } from "@/lib/wholesale";
import {
  listNhanhOrders,
  mapNhanhStatus,
  isNhanhMock,
  isNhanhV3Configured,
  postV3, type NhanhCred } from "@/lib/nhanh";
import {
  addDaysStr,
  normPhone,
  parseVn,
  vnDateStr,
} from "@/lib/nhanh-sync-utils";
import {
  buildNhanhImportNote,
  buildNhanhResaleNote,
  extractNhanhProductNames,
} from "@/lib/nhanh-import-success";
import { layCauHinhNhanh } from "@/lib/nhanh-cred";

export type SyncResult = {
  ok: boolean;
  reason?: string;
  scanned: number;
  matched: number;
  inserted: number;
  updated: number;
  leadsCreated: number;
  /** Số đơn Nhanh trạng thái Thành công (da_giao) trong lần đồng bộ này. */
  successOrders: number;
  windows: number;
  /**
   * TRUE = lượt quét đã CHẠM TRẦN (số cửa sổ ngày hoặc số trang) và còn đơn CHƯA đọc
   * tới. Trước đây trần cắt âm thầm mà vẫn trả ok:true — người dùng thấy "Đồng bộ xong"
   * rồi tin rằng /reconcile đã đủ đơn, trong khi tiền của quãng bị cắt không bao giờ
   * hiện ra. Nay báo rõ để còn thu hẹp kỳ lọc mà quét lại.
   */
  partial: boolean;
  /** Mô tả chỗ bị cắt (hiện cho người dùng). */
  partialNote?: string;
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
  cred: NhanhCred | undefined,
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
      const winTo =
        addDaysStr(curFrom, 30) > toStr ? toStr : addDaysStr(curFrom, 30);
      let next: unknown = null;
      let page = 0;
      do {
        const j = (await postV3("/order/list", {
          filters: { createdAtFrom: fromTs(curFrom), createdAtTo: toTs(winTo) },
          paginator: { size: 100, ...(next ? { next } : {}) },
        }, cred)) as {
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
    console.error(
      "[nhanh] listNhanhOrdersV3Money lỗi — lượt này bỏ đối chiếu v3:",
      e,
    );
  }
  return map;
}

/**
 * Đồng bộ đơn Nhanh -> khớp SĐT lead CRM -> upsert vào shipping_orders (đối soát COD).
 * KHÔNG yêu cầu lead có sẵn trong CRM: nếu SĐT chưa có lead, tự tạo lead mới
 * (trạng thái len_don + delivered_at) để đơn vào đúng hàng chờ chăm resale.
 * - Phạm vi: TỪ ngày lead CRM cũ nhất -> nay (yêu cầu "không chỉ từ hiện tại").
 * - MỌI trạng thái (không lọc) — hiện đủ để đối soát.
 * - Dedup theo nhanhOrderId: đã có -> UPDATE (trạng thái/COD/raw), chưa có -> INSERT.
 *   KHÔNG đụng cod_paid (đối soát tiền vẫn nhập tay).
 * - COD = tiền v3 (payment.codAmount) — nguồn DUY NHẤT (đã gỡ công thức v2).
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
    leadsCreated: 0,
    successOrders: 0,
    windows: 0,
    partial: false,
  };
  if (isNhanhMock()) return { ...base, reason: "nhanh_not_configured" };
  // 30/09/2026 — NHIỀU CỬA HÀNG: có job thì hỏi Nhanh bằng tài khoản CỦA JOB đó (HC COS có
  // cửa hàng riêng); job chưa cắm Nhanh → thôi. Không job (dọn tổng) = tài khoản chung.
  let cred: NhanhCred | undefined;
  if (scopeProjectId) {
    const ch = await layCauHinhNhanh(scopeProjectId);
    if (!ch) return { ...base, reason: "nhanh_not_configured" };
    cred = ch;
  }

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

  // MỘT SĐT có thể có NHIỀU lead (khách cũ mua lại — cờ source_meta.returning). Trước
  // đây chỉ giữ lead MỚI NHẤT mỗi SĐT, nên mọi đơn Nhanh của số đó — kể cả đơn từ 3
  // tháng trước — đều dồn về lead mới nhất: COD gắn sai lead, và delivered_at của lead
  // mới bị set bởi đơn CŨ (lead nhảy vào hàng chờ chăm sóc sớm hơn thực tế).
  // Nay giữ CẢ DANH SÁCH lead theo SĐT rồi chọn lead có ngày tạo GẦN NGÀY TẠO ĐƠN nhất
  // mà không muộn hơn đơn (đơn không thể có trước lead sinh ra nó); không có lead nào
  // sớm hơn đơn thì lùi về lead cũ nhất.
  const phoneMap = new Map<
    string,
    { leadId: number; projectId: number; createdAt: Date }[]
  >();
  let oldest = allLeads[0].createdAt;
  for (const l of allLeads) {
    if (l.createdAt < oldest) oldest = l.createdAt;
    const p = normPhone(l.phone);
    if (!p) continue;
    const arr = phoneMap.get(p);
    const entry = {
      leadId: l.id,
      projectId: l.projectId,
      createdAt: l.createdAt,
    };
    if (arr) arr.push(entry);
    else phoneMap.set(p, [entry]);
  }

  /** Lead khớp nhất với 1 đơn: tạo TRƯỚC đơn và gần đơn nhất (fallback: lead cũ nhất). */
  function pickLead(phone: string, orderAt: Date | null) {
    const arr = phoneMap.get(phone);
    if (!arr || arr.length === 0) return null;
    if (arr.length === 1 || !orderAt) return arr[0];
    let best = null as (typeof arr)[number] | null;
    for (const c of arr) {
      if (c.createdAt > orderAt) continue; // lead sinh SAU đơn → không thể là nguồn
      if (!best || c.createdAt > best.createdAt) best = c;
    }
    if (best) return best;
    return arr.reduce((a, b) => (a.createdAt <= b.createdAt ? a : b));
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
  // Đơn KHÔNG khớp SĐT nào → sẽ tạo lead mới
  const unmatched: Map<
    string,
    Awaited<ReturnType<typeof listNhanhOrders>>["orders"][number]
  > = new Map();
  let scanned = 0;
  let windows = 0;
  let cursor = startStr;
  const MAX_WINDOWS = 60; // chặn runaway (≈ 600 ngày)
  const MAX_PAGES = 40;
  // Ghi lại CHỖ BỊ CẮT thay vì lặng lẽ dừng.
  const truncated: string[] = [];

  while (cursor <= endStr && windows < MAX_WINDOWS) {
    const winEnd =
      addDaysStr(cursor, 9) > endStr ? endStr : addDaysStr(cursor, 9);
    windows++;
    let page = 1;
    let totalPages = 1;
    do {
      const { orders, totalPages: tp } = await listNhanhOrders(
        cursor,
        winEnd,
        page,
        100,
        undefined,
        cred,
      );
      totalPages = tp;
      for (const o of orders) {
        scanned++;
        const phone = normPhone(o.customerMobile);
        const hit = pickLead(phone, parseVn(o.createdDateTime));
        if (hit && o.id) {
          matched.set(o.id, {
            order: o,
            leadId: hit.leadId,
            projectId: hit.projectId,
          });
        } else if (o.id && phone && phone.length >= 10) {
          // KHÔNG khớp lead nào → tạo lead mới (chỉ khi có SĐT hợp lệ)
          unmatched.set(o.id, o);
        }
      }
      page++;
      if (page > MAX_PAGES && page <= totalPages) {
        truncated.push(
          `${cursor}→${winEnd}: mới đọc ${MAX_PAGES}/${totalPages} trang`,
        );
      }
    } while (page <= totalPages && page <= MAX_PAGES);
    cursor = addDaysStr(winEnd, 1);
  }
  if (cursor <= endStr) {
    truncated.push(
      `chạm trần ${MAX_WINDOWS} cửa sổ — chưa quét từ ${cursor} tới ${endStr}`,
    );
  }
  const partial = truncated.length > 0;
  const partialNote = partial ? truncated.slice(0, 3).join(" · ") : undefined;
  if (partial)
    console.warn(`[nhanh sync] QUÉT THIẾU: ${truncated.join(" · ")}`);

  if (matched.size === 0 && unmatched.size === 0)
    return {
      ...base,
      ok: true,
      scanned,
      windows,
      partial,
      partialNote,
      reason: "no_match",
    };

  // NGUỒN COD MỚI (v3 payment.codAmount) — kéo theo mã đơn, CHẠY SONG SONG với cách tính
  // cũ (v2) để log đối chiếu ≥5 ngày rồi mới gỡ nhánh v2. Lỗi/thiếu token → Map rỗng →
  // tự lùi về COD tính kiểu v2 (không chặn đối soát).
  const v3Money = await listNhanhOrdersV3Money(startStr, endStr, cred);

  // 3) Upsert thủ công (không có unique constraint trên nhanh_order_id). Bọc TRANSACTION
  //    + advisory lock cấp giao dịch để TUẦN TỰ HÓA nhiều lần sync chạy chồng nhau: nếu
  //    hai sync cùng thấy existMap rỗng cho 1 đơn mới, cả hai sẽ INSERT → /reconcile cộng
  //    COD HAI LẦN. Có lock, sync thứ 2 chờ sync thứ 1 commit, đọc lại existMap (đã thấy
  //    row vừa chèn) → UPDATE thay vì INSERT. existMap PHẢI đọc trong tx (sau lock).
  const allIds = [...matched.keys(), ...unmatched.keys()];
  let inserted = 0;
  let updated = 0;
  let leadsCreated = 0;
  let successOrders = 0;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(732001)`);
    const existing = await tx
      .select({
        id: shippingOrders.id,
        nhanhOrderId: shippingOrders.nhanhOrderId,
        createdBy: shippingOrders.createdBy,
      })
      .from(shippingOrders)
      .where(inArray(shippingOrders.nhanhOrderId, allIds));
    const existMap = new Map(existing.map((e) => [e.nhanhOrderId!, e]));

    // XỬ LÝ ĐƠN KHỚP LEAD (matched)
    for (const { order: o, leadId, projectId } of matched.values()) {
      const status = mapNhanhStatus(o.statusCode || o.statusName);
      if (status === "da_giao") successOrders++;
      const v3 = v3Money.get(o.id);
      const cod = v3?.codAmount ?? 0;
      if (!v3)
        console.warn(
          `[nhanh] order=${o.id} status=${status} thiếu v3 codAmount — giữ số cũ / để 0, sync lại lượt sau`,
        );
      const note = [
        o.statusName || "—",
        o.saleName || "—",
        o.trafficSourceName || "—",
      ].join(" · ");
      const createdAt = parseVn(o.createdDateTime) ?? new Date();
      const shippedAt =
        status === "da_giao" ? parseVn(o.deliveryDate, true) : null;
      const rawWithV3 = { ...(o.raw as object), _v3: v3 ?? null };
      const found = existMap.get(o.id);
      if (found) {
        await tx
          .update(shippingOrders)
          .set({
            status,
            note,
            carrier: o.carrierName,
            rawResponse: rawWithV3,
            updatedAt: new Date(),
            ...(found.createdBy === null && v3 ? { codAmount: cod } : {}),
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
          createdBy: null,
          createdAt,
          shippedAt,
        });
        inserted++;
      }

      if (status === "da_giao") {
        await tx
          .update(leads)
          .set({ deliveredAt: shippedAt ?? new Date(), updatedAt: new Date() })
          .where(and(eq(leads.id, leadId), isNull(leads.deliveredAt)));
      }
    }

    // XỬ LÝ ĐƠN KHÔNG KHỚP LEAD → TẠO LEAD MỚI
    // Khách sỉ / khách riêng: lead mới mang cờ ẩn (22/09/2026 — đường này chưa kiểm).
    const soKhachSi = await wholesalePhoneSet(
      [...unmatched.values()].map((o) => o.customerMobile),
    );
    for (const [nhanhId, o] of unmatched) {
      const status = mapNhanhStatus(o.statusCode || o.statusName);
      if (status === "da_giao") successOrders++;
      const v3 = v3Money.get(nhanhId);
      const cod =
        v3?.codAmount ?? Math.max(0, o.calcTotalMoney - o.moneyDeposit);
      const product = extractNhanhProductNames(o.raw);
      const orderNote = buildNhanhImportNote(o, cod);
      const resaleNote = buildNhanhResaleNote(o);
      const createdAt = parseVn(o.createdDateTime) ?? new Date();
      const shippedAt =
        status === "da_giao" ? parseVn(o.deliveryDate, true) : null;
      const deliveredAt = shippedAt ?? createdAt;
      const rawWithV3 = { ...(o.raw as object), _v3: v3 ?? null };
      const phone = normPhone(o.customerMobile);

      const found = existMap.get(nhanhId);
      if (found) {
        // Đã có shipping_order (từ lần sync trước) → chỉ update
        await tx
          .update(shippingOrders)
          .set({
            status,
            note: orderNote,
            carrier: o.carrierName,
            rawResponse: rawWithV3,
            shippedAt: deliveredAt,
            updatedAt: new Date(),
            ...(found.createdBy === null && v3 ? { codAmount: cod } : {}),
          })
          .where(eq(shippingOrders.id, found.id));
        updated++;
        continue;
      }

      // Tạo lead mới
      const [newLead] = await tx
        .insert(leads)
        .values({
          projectId: scopeProjectId ?? 0,
          name: (o.customerName || "Khách Nhanh").trim(),
          phone,
          address: o.customerAddress,
          product,
          qty: 1,
          value: o.calcTotalMoney > 0 ? o.calcTotalMoney : cod,
          realValue: cod > 0 ? cod : o.calcTotalMoney,
          status: "len_don",
          wholesale: soKhachSi.has(phone),
          closedAt: createdAt,
          deliveredAt,
          note: orderNote,
          resaleNote,
          sourceMeta: {
            imported: true,
            nhanh_sync: true,
            nhanh_order_id: nhanhId,
            nhanh_sale: o.saleName || null,
            nhanh_source: o.trafficSourceName || null,
            nhanh_created: o.createdDateTime || null,
            nhanh_delivered: o.deliveryDate || null,
            nhanh_carrier: o.carrierName || null,
          },
        })
        .returning({ id: leads.id });

      leadsCreated++;

      await tx.insert(leadActivities).values([
        {
          leadId: newLead.id,
          userId: null,
          type: "tao",
          content: `Tạo từ đồng bộ đơn Nhanh #${nhanhId}`,
        },
        {
          leadId: newLead.id,
          userId: null,
          type: "len_don",
          content: orderNote,
        },
      ]);

      // Tạo shipping_order cho lead mới
      await tx.insert(shippingOrders).values({
        leadId: newLead.id,
        projectId: scopeProjectId ?? 0,
        nhanhOrderId: nhanhId,
        carrier: o.carrierName,
        status,
        codAmount: cod,
        customerName: o.customerName || "—",
        customerMobile: phone,
        customerAddress: o.customerAddress,
        note: orderNote,
        isMock: false,
        rawResponse: rawWithV3,
        createdBy: null,
        createdAt,
        shippedAt: deliveredAt,
        updatedAt: new Date(),
      });
      inserted++;
    }
  });

  return {
    ok: true,
    scanned,
    matched: matched.size + unmatched.size,
    inserted,
    updated,
    leadsCreated,
    successOrders,
    windows,
    partial,
    partialNote,
  };
}
