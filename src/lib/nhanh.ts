// Client Nhanh.vn Open API — tính năng "Lên đơn giao hàng" (API v2 classic).
//
// CHẾ ĐỘ MOCK: chưa cấu hình đủ env (NHANH_APP_ID / NHANH_ACCESS_TOKEN /
// NHANH_BUSINESS_ID) → KHÔNG gọi mạng, trả đơn giả để test toàn luồng. Cắm đủ env
// → gọi API thật.
//
// Tài liệu v2: https://apidocs.nhanh.vn/v2/order/add · danh mục carrier/depot/user.
// TẤT CẢ map field Nhanh nằm ở src/lib/nhanh-order.ts (đổi v3 chỉ sửa file đó).

import type { ShippingOrder } from "@/db/schema";
import {
  buildNhanhV2Payload,
  buildNhanhV3Payload,
  type NhanhOrderInput,
} from "@/lib/nhanh-order";

// Base v2 THẬT (đã xác thực bằng token app 77954). Data endpoints + order/add đều ở đây.
const NHANH_V2_BASE = "https://pos.open.nhanh.vn/api";

export type LocalShippingStatus = ShippingOrder["status"];

export type ShipOrderResult =
  | {
      ok: true;
      isMock: boolean;
      nhanhOrderId: string;
      carrier: string | null;
      status: LocalShippingStatus;
      rawRequest: unknown;
      rawResponse: unknown;
    }
  | {
      ok: false;
      isMock: boolean;
      error: string;
      rawRequest: unknown;
      rawResponse: unknown;
    };

export function isNhanhConfigured(): boolean {
  return Boolean(
    process.env.NHANH_APP_ID &&
      process.env.NHANH_ACCESS_TOKEN &&
      process.env.NHANH_BUSINESS_ID,
  );
}

/** Đang chạy mock (chưa cắm key thật)? */
export function isNhanhMock(): boolean {
  return !isNhanhConfigured();
}

/** POST form v2: version + appId(apiKey) + businessId + accessToken + data(JSON). */
async function postV2(path: string, data: unknown): Promise<unknown> {
  const body = new URLSearchParams({
    version: "2.0",
    appId: process.env.NHANH_APP_ID!,
    businessId: process.env.NHANH_BUSINESS_ID!,
    accessToken: process.env.NHANH_ACCESS_TOKEN!,
    data: JSON.stringify(data ?? {}),
  });
  const res = await fetch(`${NHANH_V2_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  return res.json().catch(() => null);
}

// ─── v3 (ĐANG MIGRATE — v2 EOL 31/08/2026) ──────────────────────────────────────
// Khác v2: auth ở HEADER `Authorization: {token}`, appId+businessId ở QUERY, body JSON.
// Token v3 RIÊNG (NHANH_ACCESS_TOKEN_V3) — v2 token KHÔNG dùng được (ERR_INVALID_VERSION).
const NHANH_V3_BASE = "https://pos.open.nhanh.vn/v3.0";

export function isNhanhV3Configured(): boolean {
  return Boolean(
    process.env.NHANH_APP_ID &&
      process.env.NHANH_BUSINESS_ID &&
      process.env.NHANH_ACCESS_TOKEN_V3,
  );
}

/** POST v3: query appId+businessId + header Authorization(token v3) + body JSON. */
export async function postV3(path: string, body: unknown): Promise<unknown> {
  const q = new URLSearchParams({
    appId: process.env.NHANH_APP_ID!,
    businessId: process.env.NHANH_BUSINESS_ID!,
  });
  const res = await fetch(`${NHANH_V3_BASE}${path}?${q.toString()}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: process.env.NHANH_ACCESS_TOKEN_V3!,
    },
    body: JSON.stringify(body ?? {}),
    cache: "no-store",
  });
  return res.json().catch(() => null);
}

/** Danh sách hãng VC v3 (kèm services[].id — serviceId cần cho order/add v3 sau này). */
export async function getNhanhCarriersV3(): Promise<NhanhCarrier[]> {
  const j = (await postV3("/shipping/carrier", {})) as {
    code?: number;
    data?: unknown;
  } | null;
  if (!j || j.code !== 1) throw new Error("v3 carrier trả code≠1");
  const list = objValues<NhanhCarrier>(j.data).map((c) => ({
    id: c.id,
    name: c.name,
  }));
  const self = list.find((c) => c.id === 12);
  return self ? [self, ...list.filter((c) => c.id !== 12)] : list;
}

// ─── Danh mục (carrier / depot) — CACHE + MOCK; nối API thật khi có accessCode ───
export type NhanhCarrier = { id: number; name: string };
export type NhanhDepot = { id: number; name: string };

// CHỈ giữ hãng đã KIỂM CHỨNG id thật (Tự vận chuyển = 12). Trước đây danh sách này bịa
// id cho hãng thật (J&T ghi 6, thật là 24 — thấy trong webhook đơn 817332273) → khi API
// carrier lỗi, sale chọn "J&T" mà đơn đi với id sai, không ai biết. Thà thiếu lựa chọn
// còn hơn gửi id sai sang Nhanh.
const MOCK_CARRIERS: NhanhCarrier[] = [{ id: 12, name: "Tự vận chuyển" }];
const MOCK_DEPOTS: NhanhDepot[] = [{ id: 0, name: "Kho mặc định" }];

// v2 trả data dạng OBJECT keyed theo id ({ "2": {...}, "5": {...} }) → Object.values.
function objValues<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") return Object.values(data as object) as T[];
  return [];
}

// Data endpoint Nhanh v2 cần {page, icpp} — thiếu param trả "Invalid data".
const V2_LIST_PARAMS = { page: 1, icpp: 50 };

// Cache danh sách hãng VC (per-lambda 10'): hàm này gọi API NHANH THẬT, mà mỗi trang lead
// đã chốt gọi 1 lần → phí + chậm + tốn quota. Chỉ cache KẾT QUẢ THẬT (không cache mock khi
// API lỗi, để lượt sau thử lại). Hãng VC gần như không đổi.
let carrierCache: { at: number; data: NhanhCarrier[] } | null = null;
const CARRIER_TTL_MS = 10 * 60 * 1000;

/** Danh sách hãng VC. Ưu tiên v3 (đang migrate) → v2 → mock. Cache 10' kết quả thật. */
export async function getNhanhCarriers(): Promise<NhanhCarrier[]> {
  if (carrierCache && Date.now() - carrierCache.at < CARRIER_TTL_MS) {
    return carrierCache.data;
  }
  const cacheReal = (list: NhanhCarrier[]) => {
    carrierCache = { at: Date.now(), data: list };
    return list;
  };
  if (isNhanhV3Configured()) {
    try {
      const list = await getNhanhCarriersV3();
      if (list.length) return cacheReal(list);
    } catch (e) {
      console.error("[nhanh] getNhanhCarriersV3 lỗi — tạm lùi v2:", e);
    }
  }
  if (isNhanhMock()) return MOCK_CARRIERS;
  try {
    const j = (await postV2("/shipping/carrier", V2_LIST_PARAMS)) as {
      data?: unknown;
    };
    const list = objValues<NhanhCarrier>(j?.data).map((c) => ({
      id: c.id,
      name: c.name,
    }));
    if (!list.length) return MOCK_CARRIERS;
    // Đưa "Tự Vận Chuyển" (id 12) lên đầu — mặc định công ty tự giao.
    const self = list.find((c) => c.id === 12);
    return cacheReal(self ? [self, ...list.filter((c) => c.id !== 12)] : list);
  } catch (e) {
    // KHÔNG giấu lỗi: Nhanh lỗi (token hết hạn/timeout) mà trả mock âm thầm → sale lên
    // đơn với hãng mặc định sai mà không ai biết. Log để phát hiện sự cố tích hợp.
    console.error("[nhanh] getNhanhCarriers lỗi — tạm dùng danh sách mock:", e);
    return MOCK_CARRIERS;
  }
}

// TODO(v3): path v3 cho danh sách kho CHƯA rõ (đã thử /v3.0/store/depot[/list], /v3.0/depot/list
// đều 404 — Nhanh chưa ra/khác tên). GIỮ v2 + depotId 216221 hardcode ở ship-actions cho tới
// khi có path v3 chính thức (KHÔNG đoán path — sai kho = lệch tồn/giao nhầm).
/** Danh sách kho. Mock khi chưa cắm key; thật = POST /api/store/depot (v2). */
export async function getNhanhDepots(): Promise<NhanhDepot[]> {
  if (isNhanhMock()) return MOCK_DEPOTS;
  try {
    const j = (await postV2("/store/depot", V2_LIST_PARAMS)) as { data?: unknown };
    const list = objValues<NhanhDepot>(j?.data).map((d) => ({
      id: d.id,
      name: d.name,
    }));
    return list.length ? list : MOCK_DEPOTS;
  } catch (e) {
    console.error("[nhanh] getNhanhDepots lỗi — tạm dùng kho mock:", e);
    return MOCK_DEPOTS;
  }
}

// ─── Liệt kê đơn (order/index) — để đồng bộ đơn Nhanh khớp SĐT lead CRM về đối soát COD ──
export type NhanhOrderRow = {
  id: string;
  customerMobile: string;
  customerName: string;
  customerAddress: string | null;
  calcTotalMoney: number;
  moneyDeposit: number;
  moneyTransfer: number;
  creditAmount: number;
  statusCode: string; // "Success"/"Shipping"/"CarrierCanceled"/...
  statusName: string; // "Thành công"/"HVC hủy"/...
  saleName: string;
  trafficSourceName: string;
  carrierName: string | null;
  createdDateTime: string; // "YYYY-MM-DD HH:mm:ss" giờ VN
  deliveryDate: string | null; // "YYYY-MM-DD"
  raw: unknown;
};

export type ListNhanhOrdersOpts = {
  /** Lọc trạng thái — VD: ["Success"] cho đơn giao thành công. */
  statuses?: string[];
  fromDeliveryDate?: string;
  toDeliveryDate?: string;
};

/**
 * Liệt kê đơn Nhanh trong khoảng ngày (≤10 ngày/lần theo giới hạn API), 1 trang.
 * Trả rỗng khi mock/chưa cấu hình. fromDate/toDate dạng "YYYY-MM-DD".
 */
export async function listNhanhOrders(
  fromDate: string,
  toDate: string,
  page = 1,
  icpp = 100,
  opts?: ListNhanhOrdersOpts,
): Promise<{ orders: NhanhOrderRow[]; totalPages: number; totalRecords: number }> {
  if (isNhanhMock()) return { orders: [], totalPages: 0, totalRecords: 0 };
  const payload: Record<string, unknown> = { fromDate, toDate, page, icpp };
  if (opts?.statuses?.length) payload.statuses = opts.statuses;
  if (opts?.fromDeliveryDate) payload.fromDeliveryDate = opts.fromDeliveryDate;
  if (opts?.toDeliveryDate) payload.toDeliveryDate = opts.toDeliveryDate;
  const j = (await postV2("/order/index", payload)) as {
    code?: number;
    data?: {
      orders?: unknown;
      totalPages?: number;
      totalRecords?: number;
    };
  } | null;
  if (!j || j.code !== 1 || !j.data) return { orders: [], totalPages: 0, totalRecords: 0 };
  const arr = objValues<Record<string, unknown>>(j.data.orders);
  const orders: NhanhOrderRow[] = arr.map((o) => ({
    id: String(o.id ?? ""),
    customerMobile: String(o.customerMobile ?? ""),
    customerName: String(o.customerName ?? ""),
    customerAddress: (o.customerAddress as string) ?? null,
    calcTotalMoney: Number(o.calcTotalMoney ?? 0),
    moneyDeposit: Number(o.moneyDeposit ?? 0),
    moneyTransfer: Number(o.moneyTransfer ?? 0),
    creditAmount: Number(o.creditAmount ?? 0),
    statusCode: String(o.statusCode ?? ""),
    statusName: String(o.statusName ?? ""),
    saleName: String(o.saleName ?? ""),
    trafficSourceName: String(o.trafficSourceName ?? ""),
    carrierName: (o.carrierName as string) ?? null,
    createdDateTime: String(o.createdDateTime ?? ""),
    deliveryDate: (o.deliveryDate as string) ?? null,
    raw: o,
  }));
  return {
    orders,
    totalPages: Number(j.data.totalPages ?? 1),
    totalRecords: Number(j.data.totalRecords ?? 0),
  };
}

/**
 * Map trạng thái đơn Nhanh -> nhóm nội bộ. Nhận CẢ:
 *  • mã số (webhook): 40 đóng gói · 54 mới · 56 xác nhận · 59 đang chuyển · 60 GIAO ·
 *    61 thất bại · 63/64 hủy.
 *  • statusCode chữ (order/index): Success/Shipping/Returning/CarrierCanceled/… (khớp CHỨA).
 *  • statusName tiếng Việt: Thành công/Đang chuyển/HVC hủy/Đang hoàn/… (khớp CHỨA).
 * Thứ tự kiểm QUAN TRỌNG: hủy → hoàn/trả → giao → đang giao → xác nhận → mặc định chờ.
 */
export function mapNhanhStatus(raw: unknown): LocalShippingStatus {
  const s = String(raw ?? "").toLowerCase();
  const code = Number(raw);
  const has = (...k: string[]) => k.some((x) => s.includes(x));
  // "hủy" (có dấu) khớp thẳng; bản KHÔNG dấu "huy" phải dùng ranh giới TỪ \bhuy\b —
  // nếu includes("huy") trần sẽ dính "c-huy-ển" (đang CHUYỂN = đang giao) → phân loại
  // nhầm đơn đang giao thành đã hủy (sai trạng thái + rớt COD). (bug bắt được bằng test)
  if (
    [63, 64].includes(code) ||
    s.includes("cancel") ||
    s.includes("hủy") ||
    /\bhuy\b/.test(s) ||
    s.includes("abort")
  )
    return "huy";
  if (
    [61, 62, 71, 72, 73, 74].includes(code) ||
    has("return", "fail", "hoàn", "hoan", "thất bại", "that bai")
  )
    return "tra_hang";
  if (code === 60 || has("success", "delivered", "complete", "thành công", "thanh cong"))
    return "da_giao";
  if (
    [57, 58, 59].includes(code) ||
    has("shipping", "delivering", "transport", "đang chuyển", "dang chuyen", "đang giao")
  )
    return "dang_giao";
  if (
    [40, 42, 43, 56].includes(code) ||
    has("confirm", "packing", "pack", "đóng gói", "dong goi", "xác nhận", "xac nhan")
  )
    return "da_xac_nhan";
  return "cho_xac_nhan"; // "New"/"Mới" + mặc định
}

/** Rút orderId + carrier từ response order/add v3 (thử nhiều vị trí — chốt ở đơn thật). */
function parseV3OrderAdd(
  j: unknown,
): { ok: true; id: string; carrier: string | null } | { ok: false } {
  if (!j || typeof j !== "object") return { ok: false };
  const o = j as {
    code?: number;
    data?: {
      id?: string | number;
      orderId?: string | number;
      info?: { id?: string | number; carrierName?: string };
      carrierName?: string;
    };
  };
  if (o.code !== 1) return { ok: false };
  const d = o.data ?? {};
  const rawId = d.id ?? d.orderId ?? d.info?.id;
  if (rawId == null || String(rawId).trim() === "") return { ok: false };
  return {
    ok: true,
    id: String(rawId),
    carrier: d.carrierName ?? d.info?.carrierName ?? null,
  };
}

/**
 * Tạo đơn giao. Mock khi chưa cấu hình env.
 * v3 LÀ ĐƯỜNG CHÍNH (v2 EOL 31/08/2026). v2 chỉ là LƯỚI ĐỠ TỰ ĐỘNG: nếu v3 lỗi/chưa khớp
 * payload thì đơn vẫn đi bằng v2 (không sale nào bị kẹt) — gỡ v2 sau khi đơn v3 thật đầu
 * tiên chạy ổn. Mỗi lần v3 lỗi đều LOG nguyên response để chốt đúng payload.
 */
export async function createShipOrder(
  input: NhanhOrderInput,
): Promise<ShipOrderResult> {
  const rawRequest = buildNhanhV2Payload(input);

  // ----- MOCK -----
  if (isNhanhMock()) {
    const mockId = `MOCK-${input.appOrderId}-${(input.customerMobile || "0").slice(-4)}`;
    return {
      ok: true,
      isMock: true,
      nhanhOrderId: mockId,
      carrier: input.carrierId === 12 ? "Tự vận chuyển" : "MOCK Express",
      status: "cho_xac_nhan",
      rawRequest,
      rawResponse: { code: 1, mock: true, data: { orderId: mockId } },
    };
  }

  // ----- v3 (ĐƯỜNG CHÍNH) -----
  if (isNhanhV3Configured()) {
    const v3Request = buildNhanhV3Payload(input);
    try {
      const j3 = await postV3("/order/add", v3Request);
      const parsed = parseV3OrderAdd(j3);
      if (parsed.ok) {
        return {
          ok: true,
          isMock: false,
          nhanhOrderId: parsed.id,
          carrier: parsed.carrier,
          status: "cho_xac_nhan",
          rawRequest: v3Request,
          rawResponse: j3,
        };
      }
      // v3 trả lời RÕ là chưa tạo được → BÁO LỖI, KHÔNG lùi v2.
      // (Chốt với sếp 03/08/2026: bỏ hẳn v2 — Nhanh tắt v2 ngày 30/11/2026, và giữ 2
      // đường song song còn tạo rủi ro đơn đôi. Lỗi hiện nguyên văn để sửa cho đúng.)
      console.error(
        `[nhanh] v3 order/add lỗi: ${JSON.stringify(j3)?.slice(0, 800)}`,
      );
      const msg3 =
        (j3 as { messages?: unknown } | null)?.messages ?? "không rõ nguyên nhân";
      return {
        ok: false,
        isMock: false,
        error: `Nhanh từ chối đơn: ${typeof msg3 === "string" ? msg3 : JSON.stringify(msg3)}`,
        rawRequest: v3Request,
        rawResponse: j3,
      };
    } catch (e) {
      // LỖI MẠNG/TIMEOUT: KHÔNG biết Nhanh đã tạo đơn hay chưa. Lùi v2 lúc này là canh
      // bạc — nếu v3 đã tạo xong mới rớt kết nối thì v2 tạo ĐƠN THỨ HAI (khách nhận 2
      // kiện, thu COD 2 lần; v3 chống trùng bằng externalId còn v2 bằng id — KHÁC field
      // nên Nhanh không nhận ra trùng). Thà báo lỗi để sale bấm lại: lần bấm lại dùng
      // cùng mã đơn nên Nhanh tự dedupe.
      console.error("[nhanh] v3 order/add LỖI MẠNG → DỪNG, không lùi v2:", e);
      return {
        ok: false,
        isMock: false,
        error:
          "Mất kết nối tới Nhanh giữa chừng — CHƯA rõ đơn đã tạo hay chưa. " +
          "Kiểm tra trên Nhanh trước khi bấm lại (bấm lại dùng đúng mã đơn cũ, không tạo trùng).",
        rawRequest: v3Request,
        rawResponse: { error: String(e) },
      };
    }
  }

  // ----- v2: CHỈ dùng khi CHƯA cấu hình token v3 (dự phòng cấu hình lỗi). Nhanh tắt
  // v2 ngày 30/11/2026 — đường chính là v3 ở trên. -----
  try {
    const json = (await postV2("/order/add", rawRequest)) as {
      code?: number;
      data?: { orderId?: string | number; carrierName?: string };
      messages?: unknown;
      errorCode?: unknown;
    } | null;
    const j = json ?? {};
    if (j.code === 1 && j.data?.orderId != null) {
      return {
        ok: true,
        isMock: false,
        nhanhOrderId: String(j.data.orderId),
        carrier: j.data.carrierName ?? null,
        status: "cho_xac_nhan",
        rawRequest,
        rawResponse: json,
      };
    }
    return {
      ok: false,
      isMock: false,
      error:
        typeof j.messages === "string"
          ? j.messages
          : `Nhanh trả code=${j.code ?? "?"} (${JSON.stringify(j.errorCode ?? j.messages ?? "")})`,
      rawRequest,
      rawResponse: json,
    };
  } catch (e) {
    return {
      ok: false,
      isMock: false,
      error: e instanceof Error ? e.message : "Lỗi kết nối Nhanh.vn",
      rawRequest,
      rawResponse: null,
    };
  }
}
