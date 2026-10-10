import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, shippingOrders } from "@/db/schema";
import {
  listNhanhOrders,
  mapNhanhStatus,
  type NhanhOrderRow,
  type NhanhCred,
  isNhanhMock,
  postV3,
} from "@/lib/nhanh";
import { layCauHinhNhanh } from "@/lib/nhanh-cred";
import { apDungMapNhanhSale } from "@/lib/nhanh-sale-map";
import {
  addDaysStr,
  normPhone,
  parseVn,
  vnDateStr,
} from "@/lib/nhanh-sync-utils";
import { wholesalePhoneSet } from "@/lib/wholesale";

/**
 * Ngày bắt đầu quét mặc định khi import lịch sử.
 * Kiểm chứng 24/07/2026 bằng chính API app 77954: mọi khoảng TRƯỚC 05/2025 đều trả
 * `{"code":0,"messages":["No records"]}` — đơn Success sớm nhất rơi vào 05/2025. Để mốc
 * 2020 chỉ tốn ~60 lượt quét rỗng, không thêm được đơn nào.
 */
export const NHANH_IMPORT_DEFAULT_FROM = "2025-04-01";

/**
 * Job DUY NHẤT nhận đơn import từ Nhanh (sếp chốt 24/07/2026: HCMAB).
 * Gian hàng Nhanh chỉ có 1 (business 209643) mà `nhanh_order_id` là UNIQUE toàn hệ thống
 * → nếu để nhiều job cùng kéo, job chạy trước ăn hết đơn, job sau rỗng. Khoá cứng 1 job
 * cho khỏi rối; đổi bằng env khi công ty tách gian hàng riêng cho job khác.
 */
export const NHANH_IMPORT_PROJECT_SLUG =
  process.env.NHANH_IMPORT_PROJECT_SLUG || "hcmab";
// Mã trạng thái Nhanh: 60 = "Thành công" (đã giao tới tay khách). Bộ lọc của API nhận
// MÃ SỐ — truyền chuỗi "Success" thì API trả 0 đơn (im lặng, không báo lỗi).
const SUCCESS_STATUSES = [60] as const;

export type ImportSuccessOptions = {
  /** "YYYY-MM-DD" — mặc định 2020-01-01 */
  fromDate?: string;
  /** "YYYY-MM-DD" — mặc định hôm nay (VN) */
  toDate?: string;
  /** Giới hạn số cửa sổ 10 ngày/lượt (tránh timeout serverless). */
  maxWindows?: number;
};

export type ImportSuccessResult = {
  ok: boolean;
  reason?: string;
  scanned: number;
  /** Đơn Nhanh trạng thái Success (sau lọc API). */
  successOrders: number;
  /** Đơn API trả về nhưng KHÔNG phải trạng thái giao thành công (lọc lại tại CRM). */
  skippedNotSuccess: number;
  skippedNoPhone: number;
  skippedAlready: number;
  leadsCreated: number;
  leadsLinked: number;
  /** Lead vô chủ vừa được gán theo bảng "tên bên Nhanh ➜ tài khoản CRM". */
  daGanTheoMap?: number;
  /** Lead cũ CHƯA chốt (đang gọi/hẹn lại/bỏ) được nâng lên len_don vì Nhanh báo đã giao. */
  leadsUpgraded: number;
  /** Số khách (SĐT) sau khi gom đơn — 1 khách nhiều đơn vẫn tính 1. */
  customers: number;
  ordersInserted: number;
  ordersUpdated: number;
  windows: number;
  partial: boolean;
  partialNote?: string;
  /** Ngày tiếp theo cần import nếu partial — "YYYY-MM-DD". */
  nextFrom?: string;
  rangeFrom: string;
  rangeTo: string;
};

/** Rút tên SP từ payload order/index (nếu có). */
export function extractNhanhProductNames(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const list = o.productList ?? o.products;
  if (!Array.isArray(list) || list.length === 0) return null;
  const names = list
    .map((p) => {
      if (!p || typeof p !== "object") return "";
      const row = p as Record<string, unknown>;
      return String(row.productName ?? row.name ?? row.product_name ?? "").trim();
    })
    .filter(Boolean);
  return names.length ? names.join(" · ") : null;
}

/** Ghi chú hiển thị trên lead — QL/resale đọc nhanh nguồn đơn. */
export function buildNhanhImportNote(o: NhanhOrderRow, cod: number): string {
  const parts = [
    `[Nhanh #${o.id}]`,
    o.createdDateTime ? `Tạo ${o.createdDateTime}` : null,
    o.deliveryDate ? `Giao ${o.deliveryDate}` : null,
    o.saleName ? `NV ${o.saleName}` : null,
    o.trafficSourceName ? `Nguồn ${o.trafficSourceName}` : null,
    o.carrierName ? `VC ${o.carrierName}` : null,
    cod > 0 ? `COD ${cod.toLocaleString("vi-VN")}₫` : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

/** Ghi chú chăm sóc — tóm tắt SP + địa chỉ cho resale. */
export function buildNhanhResaleNote(o: NhanhOrderRow): string {
  const product = extractNhanhProductNames(o.raw);
  const parts = [
    "Import Nhanh — cần chia resale",
    product ? `SP: ${product}` : null,
    o.customerAddress ? `ĐC: ${o.customerAddress}` : null,
    o.statusName ? `TT: ${o.statusName}` : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

type V3Money = {
  codAmount: number;
  businessPayment: number;
  businessPaymentStatus: number;
  status: number;
};

async function listNhanhOrdersV3Money(
  fromStr: string,
  toStr: string,
  cred: NhanhCred | null,
): Promise<Map<string, V3Money>> {
  const map = new Map<string, V3Money>();
  // 21/08/2026 — BẮT BUỘC có cred của ĐÚNG job. Trước đây hàm này gọi Nhanh bằng token
  // trong biến môi trường; từ khi cron duyệt nhiều job, thiếu cred nghĩa là job B sẽ
  // hút đơn của gian hàng job A về làm khách của mình. Không có cred thì THÔI.
  if (!cred) return map;
  const fromTs = (s: string) =>
    Math.floor(new Date(`${s}T00:00:00+07:00`).getTime() / 1000);
  const toTs = (s: string) =>
    Math.floor(new Date(`${s}T23:59:59+07:00`).getTime() / 1000);
  try {
    let curFrom = fromStr;
    let win = 0;
    while (curFrom <= toStr && win < 40) {
      win++;
      const winTo = addDaysStr(curFrom, 30) > toStr ? toStr : addDaysStr(curFrom, 30);
      let next: unknown = null;
      let page = 0;
      do {
        const j = (await postV3("/order/list", {
          filters: {
            createdAtFrom: fromTs(curFrom),
            createdAtTo: toTs(winTo),
            statuses: [...SUCCESS_STATUSES],
          },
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
        for (const row of j.data ?? []) {
          const id = row.info?.id;
          if (id == null) continue;
          const p = row.payment ?? {};
          map.set(String(id), {
            codAmount: Number(p.codAmount ?? 0),
            businessPayment: Number(p.businessPayment ?? 0),
            businessPaymentStatus: Number(p.businessPaymentStatus ?? 0),
            status: Number(row.info?.status ?? 0),
          });
        }
        next = j.paginator?.next ?? null;
        page++;
      } while (next && page < 100);
      curFrom = addDaysStr(winTo, 1);
    }
  } catch (e) {
    console.error("[nhanh import] listNhanhOrdersV3Money lỗi:", e);
  }
  return map;
}

export type LeadCandidate = {
  leadId: number;
  status: string;
  createdAt: Date;
};

/**
 * Chọn lead trong CRM để gắn đơn Nhanh của 1 SĐT.
 *
 * Ưu tiên lead ĐÃ chốt (`chot`/`len_don`) tạo gần nhất trước ngày đặt đơn. Nếu khách chưa
 * từng chốt trong CRM (đang gọi / hẹn lại / bỏ / chờ chia) thì VẪN gắn vào lead cũ đó —
 * quyết định của sếp 24/07/2026: KHÔNG đẻ lead trùng số, mà nâng lead cũ lên `len_don` và
 * ghi rõ lịch sử mua, để sale/resale không gọi chồng nhau và không mất lịch sử cuộc gọi.
 */
export function pickLeadForPhone(
  candidates: LeadCandidate[] | undefined,
  orderAt: Date | null,
): LeadCandidate | null {
  if (!candidates || candidates.length === 0) return null;
  const closed = candidates.filter(
    (c) => c.status === "chot" || c.status === "len_don",
  );
  const pool = closed.length > 0 ? closed : candidates;
  if (pool.length === 1 || !orderAt) return pool[0];
  let best: LeadCandidate | null = null;
  for (const c of pool) {
    if (c.createdAt > orderAt) continue;
    if (!best || c.createdAt > best.createdAt) best = c;
  }
  // Mọi lead đều tạo SAU đơn (import lịch sử) → lấy lead cũ nhất cho ổn định.
  return best ?? pool.reduce((a, b) => (a.createdAt <= b.createdAt ? a : b));
}

/**
 * Ép về Date hợp lệ hoặc null. Cần thiết vì driver Neon trả kết quả `min()/max()` của
 * timestamptz dưới dạng CHUỖI, không phải Date — nhét thẳng vào Intl.format hay ghi
 * xuống cột timestamp sẽ ném RangeError "Invalid time value" và rollback cả mẻ import.
 */
export function toDateOrNull(v: unknown): Date | null {
  if (v == null || v === "") return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return isNaN(d.getTime()) ? null : d;
}

/** "12/06/2026" theo giờ VN; chuỗi rỗng nếu ngày không hợp lệ. */
function vnDayLabel(v: unknown): string {
  const d = toDateOrNull(v);
  if (!d) return "";
  const [y, m, day] = vnDateStr(d).split("-");
  return `${day}/${m}/${y}`;
}

export type NhanhPurchaseSummary = {
  count: number;
  firstAt: Date | null;
  lastAt: Date | null;
  totalCod: number;
};

/**
 * Dòng lịch sử mua hiện trên card hàng chờ resale — sếp yêu cầu resale nhìn là biết khách
 * đã đặt bao nhiêu đơn thành công và lần gần nhất từ bao giờ trước khi gọi.
 */
export function buildNhanhHistoryNote(s: NhanhPurchaseSummary): string {
  const parts = [`Đã mua ${s.count} đơn thành công (Nhanh)`];
  const dau = vnDayLabel(s.firstAt);
  const cuoi = vnDayLabel(s.lastAt);
  if (dau && cuoi && dau !== cuoi) {
    parts.push(`lần đầu ${dau}`);
    parts.push(`gần nhất ${cuoi}`);
  } else if (cuoi || dau) {
    parts.push(`ngày ${cuoi || dau}`);
  }
  if (s.totalCod > 0) parts.push(`tổng ${s.totalCod.toLocaleString("vi-VN")}₫`);
  return parts.join(" · ");
}

/**
 * Import TOÀN BỘ đơn Nhanh trạng thái Success vào CRM:
 * - Không bắt buộc lead/SĐT có sẵn — tạo lead mới nếu chưa có.
 * - Lead mới: len_don + delivered_at → vào hàng chờ chia resale.
 * - Ghi chú rõ mã đơn, SP, NV, nguồn, COD để QL chia tay.
 * - Idempotent theo nhanh_order_id (upsert shipping_orders).
 */
export async function importNhanhSuccessOrders(
  projectId: number,
  opts: ImportSuccessOptions = {},
): Promise<ImportSuccessResult> {
  // Tài khoản Nhanh của ĐÚNG job này (xem lib/nhanh-cred.ts).
  const cauHinh = await layCauHinhNhanh(projectId);
  const base: ImportSuccessResult = {
    ok: false,
    scanned: 0,
    successOrders: 0,
    skippedNotSuccess: 0,
    skippedNoPhone: 0,
    skippedAlready: 0,
    leadsCreated: 0,
    leadsLinked: 0,
    leadsUpgraded: 0,
    customers: 0,
    ordersInserted: 0,
    ordersUpdated: 0,
    windows: 0,
    partial: false,
    rangeFrom: opts.fromDate ?? NHANH_IMPORT_DEFAULT_FROM,
    rangeTo: opts.toDate ?? vnDateStr(new Date()),
  };

  if (isNhanhMock()) return { ...base, reason: "nhanh_not_configured" };
  // 30/09/2026 — job chưa cắm Nhanh (riêng hoặc dùng chung có chủ ý) thì THÔI: trước đây
  // listNhanhOrders bên dưới gọi bằng tài khoản CHUNG → job khác sẽ hút đơn HCMAB về.
  if (!cauHinh) return { ...base, reason: "nhanh_not_configured" };

  const startStr = opts.fromDate ?? NHANH_IMPORT_DEFAULT_FROM;
  const endStr = opts.toDate ?? vnDateStr(new Date());
  // 30 ngày/lượt. Đo thật 24/07/2026: gian hàng chạy 400–900 đơn Success/tháng, nên 1 lượt
  // ≈ 500 đơn — vừa gọn trong maxDuration 60s của route. Để 180 ngày/lượt là chắc chắn
  // timeout giữa transaction.
  const maxWindows = opts.maxWindows ?? 3;
  const MAX_PAGES = 40;

  // Lead hiện có trong project — khớp theo SĐT ở MỌI trạng thái (xem pickLeadForPhone).
  const projectLeads = await db
    .select({
      id: leads.id,
      phone: leads.phone,
      status: leads.status,
      createdAt: leads.createdAt,
    })
    .from(leads)
    .where(eq(leads.projectId, projectId))
    .orderBy(desc(leads.createdAt));

  const phoneMap = new Map<string, LeadCandidate[]>();
  for (const l of projectLeads) {
    const p = normPhone(l.phone);
    if (!p) continue;
    const entry: LeadCandidate = {
      leadId: l.id,
      status: l.status,
      createdAt: l.createdAt,
    };
    const arr = phoneMap.get(p);
    if (arr) arr.push(entry);
    else phoneMap.set(p, [entry]);
  }

  const ordersToProcess = new Map<string, NhanhOrderRow>();
  let scanned = 0;
  let skippedNotSuccess = 0;
  let skippedNoPhone = 0;
  let windows = 0;
  let cursor = startStr;
  const truncated: string[] = [];

  while (cursor <= endStr && windows < maxWindows) {
    const winEnd = addDaysStr(cursor, 9) > endStr ? endStr : addDaysStr(cursor, 9);
    windows++;
    let page = 1;
    let totalPages = 1;
    do {
      const { orders, totalPages: tp } = await listNhanhOrders(
        cursor,
        winEnd,
        page,
        100,
        { statuses: [...SUCCESS_STATUSES] },
        cauHinh,
      );
      totalPages = tp;
      for (const o of orders) {
        scanned++;
        if (!o.id) continue;
        // KHÔNG tin filter `statuses` của API: nếu Nhanh bỏ qua param thì trang trả VỀ CẢ
        // đơn hủy/hoàn → import thành "đã giao" + tạo lead len_don ảo (doanh thu sai).
        // Lọc lại tại CRM bằng mapNhanhStatus (đã có test cho ca "chuyển" vs "hủy").
        if (mapNhanhStatus(o.statusCode || o.statusName) !== "da_giao") {
          skippedNotSuccess++;
          continue;
        }
        const phone = normPhone(o.customerMobile);
        if (!phone || phone.length < 10) {
          skippedNoPhone++;
          continue;
        }
        ordersToProcess.set(o.id, o);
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

  const hitWindowCap = cursor <= endStr;
  if (hitWindowCap) {
    truncated.push(
      `chạm trần ${maxWindows} cửa sổ — chưa quét từ ${cursor} tới ${endStr}`,
    );
  }
  const partial = truncated.length > 0;
  const partialNote = partial ? truncated.slice(0, 3).join(" · ") : undefined;
  if (partial) console.warn(`[nhanh import] QUÉT THIẾU: ${truncated.join(" · ")}`);

  if (ordersToProcess.size === 0) {
    return {
      ...base,
      ok: true,
      scanned,
      successOrders: 0,
      skippedNotSuccess,
      skippedNoPhone,
      windows,
      partial,
      partialNote,
      nextFrom: hitWindowCap ? cursor : undefined,
      rangeFrom: startStr,
      rangeTo: endStr,
      reason: scanned === 0 ? "no_orders" : "no_valid_orders",
    };
  }

  // Chỉ kéo tiền v3 cho ĐÚNG dải đã quét ở trên (startStr → winEnd cuối), KHÔNG phải cả
  // [startStr, endStr]. Backfill thủ công quét 30 ngày/lượt mà v3 quét cả năm → hàng nghìn
  // API call thừa + risk timeout 60s giết cả mẻ. cursor = winEnd_cuối + 1 nên trừ 1 ngày.
  const scannedTo = addDaysStr(cursor, -1);
  const v3Money = await listNhanhOrdersV3Money(startStr, scannedTo, cauHinh);
  const nhanhIds = [...ordersToProcess.keys()];
  // Khách sỉ mua hàng thì đơn vẫn về CRM, nhưng lead phải khuất mắt telesale ngay từ lúc
  // tạo — nếu không, mẻ import kế tiếp lại đổ số của sếp vào hàng chờ resale.
  const soKhachSi = await wholesalePhoneSet(
    [...ordersToProcess.values()].map((o) => o.customerMobile),
  );

  let leadsCreated = 0;
  let leadsLinked = 0;
  let leadsUpgraded = 0;
  let customers = 0;
  let ordersInserted = 0;
  let ordersUpdated = 0;

  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(732001)`);

    const existing = await tx
      .select({
        id: shippingOrders.id,
        nhanhOrderId: shippingOrders.nhanhOrderId,
        leadId: shippingOrders.leadId,
        createdBy: shippingOrders.createdBy,
      })
      .from(shippingOrders)
      .where(inArray(shippingOrders.nhanhOrderId, nhanhIds));
    const existMap = new Map(existing.map((e) => [e.nhanhOrderId!, e]));

    // Gom đơn theo SĐT khách: 1 khách nhiều đơn thành công = 1 lead + nhiều
    // shipping_orders, lịch sử mua ghi thẳng lên lead để resale nhìn card là biết
    // (yêu cầu sếp 24/07/2026 — KHÔNG đẻ lead trùng số).
    const byPhone = new Map<string, NhanhOrderRow[]>();
    for (const o of ordersToProcess.values()) {
      const phone = normPhone(o.customerMobile);
      const arr = byPhone.get(phone);
      if (arr) arr.push(o);
      else byPhone.set(phone, [o]);
    }
    customers = byPhone.size;

    const codOf = (o: NhanhOrderRow) =>
      v3Money.get(o.id)?.codAmount ?? Math.max(0, o.calcTotalMoney - o.moneyDeposit);

    for (const [phone, group] of byPhone) {
      const list = [...group].sort(
        (a, b) =>
          (parseVn(a.createdDateTime)?.getTime() ?? 0) -
          (parseVn(b.createdDateTime)?.getTime() ?? 0),
      );
      const first = list[0];
      const last = list[list.length - 1];
      const firstAt = parseVn(first.createdDateTime) ?? new Date();
      const lastDeliveredAt =
        parseVn(last.deliveryDate, true) ?? parseVn(last.createdDateTime) ?? new Date();
      const firstCod = codOf(first);

      // Lần import trước đã gắn đơn vào lead nào thì GIỮ lead đó — không để lead nhảy
      // giữa 2 lượt chạy (idempotent).
      const linked = list
        .map((o) => existMap.get(o.id))
        .find((e): e is NonNullable<typeof e> => Boolean(e));
      const hit = pickLeadForPhone(phoneMap.get(phone), firstAt);
      let leadId = linked?.leadId ?? hit?.leadId ?? null;
      // Số liệu lead cũ, để không đè tiền/ngày chốt sale đã nhập tay.
      let leadCu: {
        status: string;
        closedAt: Date | null;
        deliveredAt: Date | null;
        value: number | null;
        realValue: number | null;
      } | null = null;

      if (leadId == null) {
        const [newLead] = await tx
          .insert(leads)
          .values({
            projectId,
            name: (last.customerName || "Khách Nhanh").trim(),
            phone,
            address: last.customerAddress,
            product: extractNhanhProductNames(last.raw),
            qty: 1,
            value: first.calcTotalMoney > 0 ? first.calcTotalMoney : firstCod,
            realValue: firstCod > 0 ? firstCod : first.calcTotalMoney,
            status: "len_don",
            wholesale: soKhachSi.has(phone),
            // 01/10/2026 — ngày tạo khách = ĐƠN ĐẦU trên Nhanh, không phải lúc chạy import: nạp
            // lịch sử ngược (mới → cũ) làm khách 2023 thành "mới nhất" (HC COS 10.258 khách).
            createdAt: firstAt,
            closedAt: firstAt,
            deliveredAt: lastDeliveredAt,
            note: buildNhanhImportNote(last, codOf(last)),
            // resaleNote điền ở bước tổng hợp cuối vòng (số liệu lấy từ DB).
            sourceMeta: {
              imported: true,
              nhanh_import: true,
              nhanh_order_id: first.id,
              nhanh_order_ids: list.map((o) => o.id),
              nhanh_sale: last.saleName || null,
              nhanh_source: last.trafficSourceName || null,
              nhanh_created: first.createdDateTime || null,
              nhanh_delivered: last.deliveryDate || null,
              nhanh_carrier: last.carrierName || null,
            },
          })
          .returning({ id: leads.id });

        leadId = newLead.id;
        leadsCreated++;
        await tx.insert(leadActivities).values({
          leadId,
          userId: null,
          type: "tao",
          content: `Import từ đơn Nhanh thành công (${phone})`,
        });
      } else {
        const [cur] = await tx
          .select({
            status: leads.status,
            closedAt: leads.closedAt,
            deliveredAt: leads.deliveredAt,
            value: leads.value,
            realValue: leads.realValue,
          })
          .from(leads)
          .where(eq(leads.id, leadId))
          .limit(1);
        if (!cur) continue; // lead bị xóa giữa chừng

        leadsLinked++;
        leadCu = cur;
        const wasClosed = cur.status === "chot" || cur.status === "len_don";
        if (!wasClosed) {
          leadsUpgraded++;
          await tx.insert(leadActivities).values({
            leadId,
            userId: null,
            type: "doi_trang_thai",
            content: `Nhanh báo giao thành công — nâng "${cur.status}" → "len_don".`,
          });
        }
      }

      // Mỗi đơn = 1 shipping_order + 1 mốc lịch sử trên lead (resale thấy khách đã đặt
      // những lần nào). Gom thành 2 câu INSERT/khách thay vì 2 câu/đơn — mẻ 30 ngày có
      // 600–900 đơn, ghi từng dòng là chạm trần 60s của route.
      const orderRows: (typeof shippingOrders.$inferInsert)[] = [];
      const activityRows: (typeof leadActivities.$inferInsert)[] = [];

      for (const o of list) {
        const cod = codOf(o);
        const v3 = v3Money.get(o.id);
        const orderNote = buildNhanhImportNote(o, cod);
        const rawWithV3 = { ...(o.raw as object), _v3: v3 ?? null };
        const createdAt = parseVn(o.createdDateTime) ?? new Date();
        const deliveredAt = parseVn(o.deliveryDate, true) ?? createdAt;
        const found = existMap.get(o.id);

        if (found) {
          await tx
            .update(shippingOrders)
            .set({
              status: "da_giao",
              nhanhTrangThai: 60,
              note: orderNote,
              carrier: o.carrierName,
              rawResponse: rawWithV3,
              shippedAt: deliveredAt,
              updatedAt: new Date(),
              // Đơn lên từ CRM (có createdBy) giữ COD gốc — không để số Nhanh đè số chốt.
              ...(found.createdBy === null && v3 ? { codAmount: cod } : {}),
            })
            .where(eq(shippingOrders.id, found.id));
          ordersUpdated++;
          continue;
        }

        orderRows.push({
          leadId,
          projectId,
          nhanhOrderId: o.id,
          carrier: o.carrierName,
          status: "da_giao",
          nhanhTrangThai: 60,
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
        activityRows.push({
          leadId,
          userId: null,
          type: "len_don",
          content: orderNote,
        });
      }

      if (orderRows.length > 0) {
        await tx.insert(shippingOrders).values(orderRows);
        await tx.insert(leadActivities).values(activityRows);
        ordersInserted += orderRows.length;
      }

      // Tổng hợp lịch sử mua LẤY TỪ DB, không đếm trong mẻ: mỗi lượt chỉ quét 30 ngày nên
      // khách mua tháng 5 và tháng 7 rơi vào 2 lượt khác nhau — đếm trong mẻ sẽ ghi đè
      // "đã mua 3 đơn" thành "1 đơn" ở lượt sau.
      const [tong] = await tx
        .select({
          soDon: sql<number>`count(*)::int`,
          dauTien: sql<Date | null>`min(${shippingOrders.createdAt})`,
          ganNhat: sql<Date | null>`max(${shippingOrders.createdAt})`,
          giaoGanNhat: sql<Date | null>`max(${shippingOrders.shippedAt})`,
          tongCod: sql<number>`coalesce(sum(${shippingOrders.codAmount}), 0)::bigint`,
        })
        .from(shippingOrders)
        .where(
          and(
            eq(shippingOrders.leadId, leadId),
            eq(shippingOrders.status, "da_giao"),
            eq(shippingOrders.isMock, false),
          ),
        );

      const summary: NhanhPurchaseSummary = {
        count: Number(tong?.soDon ?? list.length),
        firstAt: toDateOrNull(tong?.dauTien) ?? firstAt,
        lastAt: toDateOrNull(tong?.ganNhat) ?? parseVn(last.createdDateTime),
        totalCod: Number(tong?.tongCod ?? 0),
      };
      const deliveredAt = toDateOrNull(tong?.giaoGanNhat) ?? lastDeliveredAt;

      await tx
        .update(leads)
        .set({
          status: "len_don",
          closedAt: leadCu?.closedAt ?? summary.firstAt ?? firstAt,
          deliveredAt:
            leadCu?.deliveredAt && leadCu.deliveredAt > deliveredAt
              ? leadCu.deliveredAt
              : deliveredAt,
          // KHÔNG đè tiền sale đã chốt tay — chỉ điền khi lead cũ còn trống.
          value:
            leadCu?.value && leadCu.value > 0 ? leadCu.value : first.calcTotalMoney,
          realValue:
            leadCu?.realValue && leadCu.realValue > 0 ? leadCu.realValue : firstCod,
          resaleNote: `${buildNhanhHistoryNote(summary)} · ${buildNhanhResaleNote(last)}`,
          updatedAt: new Date(),
        })
        .where(eq(leads.id, leadId));
    }
  });

  // ĐƠN ĐẦU PHẢI CÓ CHỦ. Đơn về từ Nhanh không mang tài khoản CRM nào, nên nếu
  // quản lý đã khai "tên bên Nhanh ứng với ai" thì áp ngay tại đây — không thì
  // mỗi lần đồng bộ lại đẻ thêm một mớ đơn vô chủ, báo cáo theo người thiếu mãi.
  const daGanTheoMap = await apDungMapNhanhSale(projectId);

  return {
    ok: true,
    daGanTheoMap,
    scanned,
    successOrders: ordersToProcess.size,
    skippedNotSuccess,
    skippedNoPhone,
    skippedAlready: ordersUpdated,
    leadsCreated,
    leadsLinked,
    leadsUpgraded,
    customers,
    ordersInserted,
    ordersUpdated,
    windows,
    partial,
    partialNote,
    nextFrom: hitWindowCap ? cursor : undefined,
    rangeFrom: startStr,
    rangeTo: endStr,
  };
}
