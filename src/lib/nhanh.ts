// Client Nhanh.vn Open API v3 — "Lên đơn giao hàng" + đồng bộ đơn/danh mục.
// Tài liệu: https://apidocs.nhanh.vn/v3 (order/add · order/list · shipping/carrier ·
// shipping/location). Xác thực: token ở HEADER `Authorization`, appId + businessId ở
// QUERY, body JSON. Token riêng cho v3: NHANH_ACCESS_TOKEN_V3.
// Toàn bộ map field payload gom ở nhanh-order.ts.

import type { ShippingOrder } from "@/db/schema";
import { buildNhanhV3Payload, type NhanhOrderInput } from "@/lib/nhanh-order";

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

// 05/08/2026 — SỬA LỖI ĐỔ ĐƠN GIẢ: hàm này từng kiểm `NHANH_ACCESS_TOKEN`
// (biến của bản v2 ĐÃ GỠ khỏi dự án, không còn nơi nào dùng để gọi API). Khi
// dựng env mới trên VPS không có biến chết đó → isNhanhMock()=true → mọi lần
// "Lên đơn" trả MOCK-xxx: sale thấy thành công, ghi shipping_orders, đẩy lead
// sang len_don, bắn Purchase CAPI — nhưng kho Nhanh KHÔNG hề có đơn.
// Cờ mock BẮT BUỘC bám đúng bộ biến mà postV3() thật sự dùng.
export function isNhanhConfigured(): boolean {
  return isNhanhV3Configured();
}

/** Đang chạy mock (chưa cắm key thật)? */
export function isNhanhMock(): boolean {
  return !isNhanhConfigured();
}

// ─── Gọi API ────────────────────────────────────────────────────────────────────
// Token: NHANH_ACCESS_TOKEN_V3.
const NHANH_V3_BASE = "https://pos.open.nhanh.vn/v3.0";

/** Con trỏ phân trang của v3 /order/list (v3 dùng cursor thay vì số trang). */
const orderListCursor = new Map<string, unknown>();

export function isNhanhV3Configured(): boolean {
  return Boolean(
    process.env.NHANH_APP_ID &&
    process.env.NHANH_BUSINESS_ID &&
    process.env.NHANH_ACCESS_TOKEN_V3,
  );
}

/**
 * HẠN CHỜ khi gọi Nhanh — BẮT BUỘC, không phải tối ưu vặt.
 *
 * `order/add` được gọi TRONG một transaction đang giữ advisory lock (chống đơn đôi).
 * `fetch` mặc định không có hạn chờ, mà `statement_timeout` của Postgres KHÔNG giết được
 * kết nối đang "idle in transaction". Bể kết nối chỉ có 5 chỗ (db/index.ts) ⇒ 5 lần
 * Nhanh treo là hết sạch kết nối và TOÀN BỘ CRM đứng, không ai đăng nhập nổi.
 * 25 giây: dài hơn mọi lần gọi thật đã đo (dưới 3 giây), đủ ngắn để không nuốt bể.
 */
const HAN_CHO_MS = 25_000;

/**
 * Thông tin tài khoản Nhanh dùng cho MỘT lần gọi.
 * Xem lib/nhanh-cred.ts — chủ đã chốt mỗi job một tài khoản.
 */
export type NhanhCred = { appId: string; businessId: string; token: string };

/**
 * POST v3: query appId+businessId + header Authorization(token v3) + body JSON.
 *
 * `cred` để trống = dùng biến môi trường như trước. Giữ nhánh này để job đang chạy
 * không phải đổi gì trong lúc các job mới được cắm tài khoản riêng.
 */
export async function postV3(
  path: string,
  body: unknown,
  cred?: NhanhCred,
): Promise<unknown> {
  const appId = cred?.appId ?? process.env.NHANH_APP_ID!;
  const businessId = cred?.businessId ?? process.env.NHANH_BUSINESS_ID!;
  const token = cred?.token ?? process.env.NHANH_ACCESS_TOKEN_V3!;
  const q = new URLSearchParams({ appId, businessId });
  const res = await fetch(`${NHANH_V3_BASE}${path}?${q.toString()}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: token,
    },
    body: JSON.stringify(body ?? {}),
    cache: "no-store",
    // Quá hạn → fetch NÉM lỗi. Chỗ gọi order/add đã bắt lỗi mạng và trả câu "chưa rõ
    // đơn đã tạo hay chưa, kiểm tra trên Nhanh trước khi bấm lại" — đúng cách xử lý.
    signal: AbortSignal.timeout(HAN_CHO_MS),
  });
  return res.json().catch(() => null);
}

/**
 * ĐẶT PHÍ SHIP BÁO KHÁCH cho đơn vừa tạo.
 *
 * 26/08/2026 — BẮT BUỘC, vì đây là TIỀN. Khi không gửi khối `carrier` (đường duy nhất
 * đi được với hãng ngoài — xem nhanh-order.ts), Nhanh **bỏ qua im lặng** trường
 * `customerShipFee` ở ngoài khối đó: đơn 835270543 của khách Vũ Mộng Huyền CRM ghi COD
 * 1.016.000 mà Nhanh chỉ thu 986.000 — hụt đúng 30.000 phí ship, không báo lỗi gì.
 *
 * `/order/edit` nhận id ở `info.id` (KHÔNG phải `id` hay `orderId` — đã dò cả bốn kiểu,
 * chỉ `info.id` trả code 1) và set được `carrier.customerShipFee` trên đơn đã tạo.
 * Đã kiểm trên đơn thật: 0 → 30000.
 */
export async function datPhiShipBaoKhach(
  nhanhOrderId: string,
  phiShip: number,
  cred?: NhanhCred,
): Promise<{ ok: boolean; loi?: string }> {
  if (!(phiShip > 0)) return { ok: true };
  const id = Number(nhanhOrderId);
  if (!Number.isFinite(id) || id <= 0)
    return { ok: false, loi: "ma_don_khong_hop_le" };
  try {
    const j = (await postV3(
      "/order/edit",
      { info: { id }, carrier: { customerShipFee: phiShip } },
      cred,
    )) as { code?: number; messages?: unknown } | null;
    if (j?.code === 1) return { ok: true };
    return { ok: false, loi: JSON.stringify(j?.messages ?? j).slice(0, 200) };
  } catch (e) {
    return { ok: false, loi: e instanceof Error ? e.message : "loi_mang" };
  }
}

/** Danh sách hãng VC v3 (kèm services[].id — serviceId cần cho order/add v3 sau này). */
export async function getNhanhCarriersV3(cred?: NhanhCred): Promise<NhanhCarrier[]> {
  const j = (await postV3("/shipping/carrier", {}, cred)) as {
    code?: number;
    data?: unknown;
  } | null;
  if (!j || j.code !== 1) throw new Error("v3 carrier trả code≠1");
  // GIỮ LẠI `services`. 11/08/2026 — bản cũ vứt mảng này đi, nên CRM không bao giờ gửi
  // `carrier.serviceId`; Nhanh từ chối thẳng: {"carrierServiceId":"carrier.serviceId
  // không hợp lệ"}. Sale điền đủ mọi ô mà vẫn không lên được đơn.
  // Ví dụ thật: JT Express (id 24) có ĐÚNG 1 dịch vụ (id 68 "Tiêu chuẩn"); Viettel Post
  // có 5; vài hãng (GHTK, EMS, SuperShip) không có dịch vụ nào và không cần gửi.
  const list = objValues<NhanhCarrier & { services?: unknown }>(j.data).map(
    (c) => ({
      id: c.id,
      name: c.name,
      services: objValues<{ id: number; name: string }>(c.services).map(
        (s) => ({
          id: s.id,
          name: s.name,
        }),
      ),
    }),
  );
  const self = list.find((c) => c.id === 12);
  return self ? [self, ...list.filter((c) => c.id !== 12)] : list;
}

// ─── Danh mục hãng vận chuyển — cache + danh sách dự phòng khi API lỗi ───
export type NhanhCarrier = {
  id: number;
  name: string;
  /** Dịch vụ của hãng (giao nhanh/chậm/hoả tốc…). Rỗng = hãng không đòi serviceId. */
  services?: { id: number; name: string }[];
};
export type NhanhDepot = { id: number; name: string };

// CHỈ giữ hãng đã KIỂM CHỨNG id thật (Tự vận chuyển = 12). Trước đây danh sách này bịa
// id cho hãng thật (J&T ghi 6, thật là 24 — thấy trong webhook đơn 817332273) → khi API
// carrier lỗi, sale chọn "J&T" mà đơn đi với id sai, không ai biết. Thà thiếu lựa chọn
// còn hơn gửi id sai sang Nhanh.
const FALLBACK_CARRIERS: NhanhCarrier[] = [
  // Dịch vụ của "Tự vận chuyển" đã kiểm chứng qua API 11/08/2026.
  {
    id: 12,
    name: "Tự vận chuyển",
    services: [
      { id: 24, name: "Chuyển Nhanh" },
      { id: 25, name: "Chuyển Thường" },
    ],
  },
];

// Nhanh có endpoint trả data dạng OBJECT keyed theo id → chuẩn hoá về mảng.
function objValues<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object")
    return Object.values(data as object) as T[];
  return [];
}

// Cache danh sách hãng VC (per-lambda 10'): hàm này gọi API NHANH THẬT, mà mỗi trang lead
// đã chốt gọi 1 lần → phí + chậm + tốn quota. Chỉ cache KẾT QUẢ THẬT (không cache mock khi
// API lỗi, để lượt sau thử lại). Hãng VC gần như không đổi.
// 30/09/2026 — NHIỀU CỬA HÀNG NHANH (HC COS có tài khoản riêng): cache theo businessId.
const carrierCaches = new Map<string, { at: number; data: NhanhCarrier[] }>();
const dangLamMoi = new Set<string>();
const CARRIER_TTL_MS = 10 * 60 * 1000;

/** Danh sách hãng vận chuyển (cache 10'). Lỗi API → danh sách dự phòng tối thiểu.
 *  `cred` trống = tài khoản chung (biến môi trường) như trước. */
export async function getNhanhCarriers(cred?: NhanhCred): Promise<NhanhCarrier[]> {
  const khoa = cred?.businessId ?? "env";
  const carrierCache = carrierCaches.get(khoa) ?? null;
  if (carrierCache && Date.now() - carrierCache.at < CARRIER_TTL_MS) {
    return carrierCache.data;
  }
  // HẾT HẠN NHƯNG CÓ BẢN CŨ → trả ngay, gọi Nhanh làm mới ở nền (16/09/2026). Đo trang
  // khách: 205ms khi cache còn, 600ms khi hết hạn — cứ 10 phút lại có một người ăn
  // 400ms chờ Nhanh trả lời chỉ để nhận danh sách hãng VC y như cũ.
  if (carrierCache && !dangLamMoi.has(khoa)) {
    dangLamMoi.add(khoa);
    void getNhanhCarriersV3(cred)
      .then((list) => {
        if (list.length) carrierCaches.set(khoa, { at: Date.now(), data: list });
      })
      .catch((e) => console.error("[nhanh] làm mới hãng VC nền lỗi:", e))
      .finally(() => {
        dangLamMoi.delete(khoa);
      });
    return carrierCache.data;
  }
  const cacheReal = (list: NhanhCarrier[]) => {
    carrierCaches.set(khoa, { at: Date.now(), data: list });
    return list;
  };
  try {
    const list = await getNhanhCarriersV3(cred);
    if (list.length) return cacheReal(list);
    console.error("[nhanh] /shipping/carrier trả danh sách RỖNG");
  } catch (e) {
    // KHÔNG giấu lỗi: trả danh sách dự phòng âm thầm → sale lên đơn với hãng sai mà
    // không ai biết. Chỉ còn "Tự vận chuyển" (id 12 đã kiểm chứng) làm lối thoát.
    console.error("[nhanh] getNhanhCarriers lỗi:", e);
  }
  return FALLBACK_CARRIERS;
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
  /** Mã trạng thái đơn Nhanh (số). VD 60 = giao thành công. */
  statuses?: number[];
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
  /** Tài khoản Nhanh của job (30/09/2026). Trống = tài khoản chung (biến môi trường). */
  cred?: NhanhCred,
): Promise<{
  orders: NhanhOrderRow[];
  totalPages: number;
  totalRecords: number;
}> {
  if (isNhanhMock()) return { orders: [], totalPages: 0, totalRecords: 0 };

  // v3 /order/list: lọc theo mốc thời gian UNIX (giây), phân trang bằng con trỏ `next`
  // thay vì số trang. Giữ nguyên chữ ký hàm (page/icpp) để chỗ gọi không phải sửa:
  // page > 1 nghĩa là "lấy trang kế" — dùng con trỏ đã nhớ từ lần gọi trước.
  const tsFrom = Math.floor(
    new Date(`${fromDate}T00:00:00+07:00`).getTime() / 1000,
  );
  const tsTo = Math.floor(
    new Date(`${toDate}T23:59:59+07:00`).getTime() / 1000,
  );
  // Con trỏ theo TỪNG cửa hàng — 2 job cùng quét một khoảng ngày không lẫn trang của nhau.
  const cursorKey = `${cred?.businessId ?? "env"}|${fromDate}|${toDate}|${opts?.statuses?.join(",") ?? ""}`;
  if (page <= 1) orderListCursor.delete(cursorKey);
  const next = page > 1 ? orderListCursor.get(cursorKey) : undefined;
  if (page > 1 && next === undefined) {
    return { orders: [], totalPages: 0, totalRecords: 0 }; // hết trang
  }

  const j = (await postV3("/order/list", {
    filters: {
      createdAtFrom: tsFrom,
      createdAtTo: tsTo,
      ...(opts?.statuses?.length ? { statuses: opts.statuses } : {}),
    },
    paginator: { size: Math.min(icpp, 100), ...(next ? { next } : {}) },
  }, cred)) as {
    code?: number;
    paginator?: { next?: unknown };
    data?: Array<Record<string, unknown>>;
  } | null;

  if (!j || j.code !== 1 || !Array.isArray(j.data)) {
    return { orders: [], totalPages: 0, totalRecords: 0 };
  }

  const nextCursor = j.paginator?.next;
  if (nextCursor) orderListCursor.set(cursorKey, nextCursor);
  else orderListCursor.delete(cursorKey);

  const orders: NhanhOrderRow[] = j.data.map((row) => {
    const info = (row.info ?? {}) as Record<string, unknown>;
    const addr = (row.shippingAddress ?? {}) as Record<string, unknown>;
    const pay = (row.payment ?? {}) as Record<string, unknown>;
    const carrier = (row.carrier ?? {}) as Record<string, unknown>;
    const channel = (row.channel ?? {}) as Record<string, unknown>;
    const tsToVn = (v: unknown): string => {
      const n = Number(v);
      if (!n) return "";
      // "YYYY-MM-DD HH:mm:ss" giờ VN — cùng dạng chỗ gọi vẫn parse (parseVn).
      return new Date(n * 1000)
        .toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" })
        .replace("T", " ");
    };
    return {
      id: String(info.id ?? ""),
      customerMobile: String(addr.mobile ?? ""),
      customerName: String(addr.name ?? ""),
      customerAddress: (addr.address as string) ?? null,
      calcTotalMoney: Number(pay.totalAmount ?? pay.total ?? 0),
      moneyDeposit: Number(pay.depositAmount ?? 0),
      moneyTransfer: Number(pay.transferAmount ?? 0),
      creditAmount: Number(pay.creditAmount ?? 0),
      statusCode: String(info.statusCode ?? info.status ?? ""),
      statusName: String(info.statusName ?? ""),
      saleName: String(info.saleName ?? ""),
      trafficSourceName: String(
        channel.sourceName ?? info.trafficSourceName ?? "",
      ),
      carrierName: (carrier.name as string) ?? null,
      createdDateTime: tsToVn(info.createdAt ?? info.createdDateTime),
      deliveryDate: info.deliveryAt
        ? tsToVn(info.deliveryAt).slice(0, 10)
        : null,
      raw: row,
    };
  });

  // v3 không trả tổng số trang: còn con trỏ = còn trang (page+1), hết = trang cuối.
  return {
    orders,
    totalPages: nextCursor ? page + 1 : page,
    totalRecords: orders.length,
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
  // 10/10/2026 — ĐỐI CHIẾU BẢNG MÃ CHÍNH THỨC (developers.nhanh.group/pos/model-constant,
  // lib/nhanh-trang-thai.ts): 58 = "Hãng vận chuyển hủy đơn" (trước xếp nhầm đang giao),
  // 68 = "Hết hàng", 57 = "Chờ khách xác nhận" (trước: đang giao), 73 = "Đổi kho xuất hàng"
  // (trước: trả hàng), 55 = "Đang xác nhận".
  if (
    [58, 63, 64, 68].includes(code) ||
    s.includes("cancel") ||
    s.includes("hủy") ||
    /\bhuy\b/.test(s) ||
    s.includes("abort")
  )
    return "huy";
  if (
    [61, 62, 71, 72, 74].includes(code) ||
    has("return", "fail", "hoàn", "hoan", "thất bại", "that bai")
  )
    return "tra_hang";
  if (
    code === 60 ||
    has("success", "delivered", "complete", "thành công", "thanh cong")
  )
    return "da_giao";
  if (
    code === 59 ||
    has(
      "shipping",
      "delivering",
      "transport",
      "đang chuyển",
      "dang chuyen",
      "đang giao",
    )
  )
    return "dang_giao";
  if (
    [40, 42, 43, 56, 73].includes(code) ||
    has(
      "confirm",
      "packing",
      "pack",
      "đóng gói",
      "dong goi",
      "xác nhận",
      "xac nhan",
    )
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
 * Tạo đơn giao hàng trên Nhanh. Lỗi → trả về nguyên văn thông báo của Nhanh để sale
 * biết đường sửa; KHÔNG tự thử đường khác (tránh tạo đơn trùng).
 */
export async function createShipOrder(
  input: NhanhOrderInput,
  /**
   * Tài khoản Nhanh của ĐÚNG job đang lên đơn (lib/nhanh-cred.ts).
   *
   * 26/08/2026 — BẮT BUỘC từ khi tách tài khoản theo job. Không truyền thì hàm rơi
   * về token dùng chung trong biến môi trường, nghĩa là đơn của job B bay lên gian
   * hàng của job A. Đây là kiểu hỏng im lặng: đơn tạo thành công, chỉ sai gian hàng,
   * và chỉ lộ ra khi kho bên kia thấy đơn lạ.
   *
   * BẮT BUỘC (không dấu `?`) — 26/08/2026 tôi thêm tham số này rồi QUÊN truyền ở chỗ
   * gọi duy nhất, test lại chép logic ra ngoài nên vẫn xanh. Để bắt buộc thì trình
   * biên dịch chặn được mãi mãi, không dựa vào trí nhớ.
   */
  cred: NhanhCred,
): Promise<ShipOrderResult> {
  const rawRequest = buildNhanhV3Payload(input);

  // ----- MOCK -----
  // Chỉ giả lập khi ĐANG dùng tài khoản chung từ biến môi trường VÀ biến đó chưa cấu
  // hình. Job đã cắm token riêng thì luôn chạy thật — nếu không, người bán thấy
  // "thành công" mà kho không hề có đơn.
  if (cred.token === process.env.NHANH_ACCESS_TOKEN_V3 && isNhanhMock()) {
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
  // cred luôn có (tham số bắt buộc) nên đây là đường duy nhất còn lại.
  {
    const v3Request = buildNhanhV3Payload(input);
    try {
      const j3 = await postV3("/order/add", v3Request, cred);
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
      // đường song song còn tạo rủi ro đơn đôi. Lỗi hiện nguyên văn để sửa cho đúng.)
      console.error(
        `[nhanh] v3 order/add lỗi: ${JSON.stringify(j3)?.slice(0, 800)}`,
      );
      const msg3 =
        (j3 as { messages?: unknown } | null)?.messages ??
        "không rõ nguyên nhân";
      return {
        ok: false,
        isMock: false,
        error:
          typeof msg3 === "string" && /đã tồn tại/i.test(msg3)
            ? // 19/10/2026 — trùng mã đơn CRM: nói rõ cho sale việc cần làm thay vì câu Nhanh trơn.
              `Nhanh báo đã có đơn mang mã ${input.appOrderId}. Có thể lần bấm trước đã lên đơn — mở Tình trạng đơn kiểm tra; nếu chưa có đơn, báo admin.`
            : `Nhanh từ chối đơn: ${typeof msg3 === "string" ? msg3 : JSON.stringify(msg3)}`,
        rawRequest: v3Request,
        rawResponse: j3,
      };
    } catch (e) {
      // nên Nhanh không nhận ra trùng). Thà báo lỗi để sale bấm lại: lần bấm lại dùng
      // cùng mã đơn nên Nhanh tự dedupe.
      console.error(
        "[nhanh] order/add LỖI MẠNG → DỪNG (không thử lại tự động):",
        e,
      );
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

  // Không có token v3 → KHÔNG lên đơn được. Nhanh đã dừng API cũ; báo rõ để chỉnh
  // cấu hình thay vì im lặng thất bại.
  return {
    ok: false,
    isMock: false,
    error:
      "Chưa cấu hình kết nối Nhanh (thiếu NHANH_ACCESS_TOKEN_V3) — không tạo được đơn.",
    rawRequest,
    rawResponse: null,
  };
}

// ─── SỬA ĐƠN (15/09/2026 — chị QL: "fix phần sửa được đơn hàng, luồng sale lên đơn CRM
//     chuẩn bị vào hoạt động; chỉ sửa được khi đơn ở trạng thái MỚI; không có quyền xoá") ───
//
// `/order/edit` v3: đã kiểm thật với `info.id` + `carrier.customerShipFee` (datPhiShipBaoKhach)
// và `info.tagIds` (nhãn khách). Cấu trúc còn lại (shippingAddress / products / payment /
// info.description) đi CÙNG khuôn với order/add — nhưng CHƯA có đơn thật để chứng minh
// Nhanh nhận đủ. Vì vậy hàm này KHÔNG tin code 1: sau khi edit, `docDonNhanhTheoId` đọc
// lại đơn và phía gọi so từng trường; trường nào Nhanh bỏ qua im lặng thì nói thẳng cho
// người sửa, CRM giữ theo Nhanh — không bao giờ ghi vào CRM một con số Nhanh không có.

export type DonNhanhDocLai = {
  id: string;
  status: number | null;
  ten: string;
  sdt: string;
  diaChi: string;
  wardId: number | null;
  districtId: number | null;
  cityId: number | null;
  sanPham: {
    id: number;
    ma: string;
    sl: number;
    gia: number;
    ckMoiDv: number;
  }[];
  codAmount: number | null;
  customerShipFee: number | null;
  depositAmount: number | null;
  moTa: string;
  raw: unknown;
};

/** Đọc MỘT đơn theo id Nhanh (order/list filters.ids) — dùng để kiểm sau khi sửa. */
export async function docDonNhanhTheoId(
  nhanhOrderId: string,
  cred?: NhanhCred,
): Promise<DonNhanhDocLai | null> {
  const id = Number(nhanhOrderId);
  if (!Number.isFinite(id) || id <= 0) return null;
  const j = (await postV3(
    "/order/list",
    { filters: { ids: [id] }, paginator: { size: 1 } },
    cred,
  )) as { code?: number; data?: Record<string, unknown>[] } | null;
  const row = j?.code === 1 && Array.isArray(j.data) ? j.data[0] : undefined;
  if (!row) return null;
  const info = (row.info ?? {}) as Record<string, unknown>;
  const addr = (row.shippingAddress ?? {}) as Record<string, unknown>;
  const pay = (row.payment ?? {}) as Record<string, unknown>;
  const carrier = (row.carrier ?? {}) as Record<string, unknown>;
  const sp = Array.isArray(row.products)
    ? (row.products as Record<string, unknown>[])
    : [];
  const n = (v: unknown): number | null =>
    v == null || v === "" ? null : Number(v);
  return {
    id: String(info.id ?? id),
    status: n(info.status),
    ten: String(addr.name ?? ""),
    sdt: String(addr.mobile ?? ""),
    diaChi: String(addr.address ?? ""),
    wardId: n(addr.wardId),
    districtId: n(addr.districtId),
    cityId: n(addr.cityId),
    sanPham: sp.map((p) => ({
      id: Number(p.id ?? 0),
      ma: String(p.code ?? ""),
      sl: Number(p.quantity ?? 0),
      gia: Number(p.price ?? 0),
      // ĐỌC RA discount là tiền giảm MỖI ĐƠN VỊ (khác chiều gửi — xem nhanh-order.ts).
      ckMoiDv: Number(p.discount ?? 0),
    })),
    codAmount: n(pay.codAmount),
    customerShipFee: n(carrier.customerShipFee ?? row.customerShipFee),
    depositAmount: n(
      (pay.deposit as Record<string, unknown> | undefined)?.amount ??
        pay.depositAmount,
    ),
    moTa: String(info.description ?? ""),
    raw: row,
  };
}

/** Trạng thái Nhanh "Mới" (chưa xác nhận) — mã 54 theo bảng đã đo (xem mapNhanhStatus). */
export const NHANH_TRANG_THAI_MOI = 54;

/**
 * Gửi `/order/edit` với TOÀN BỘ khuôn order/add + `info.id`. Trả code + response thô; phía
 * gọi tự đọc lại đơn để kiểm. Không mock: chưa cắm Nhanh thì không có gì để sửa.
 */
export async function editShipOrder(
  nhanhOrderId: string,
  input: NhanhOrderInput,
  cred: NhanhCred,
): Promise<
  | { ok: true; rawRequest: unknown; rawResponse: unknown }
  | { ok: false; error: string; rawRequest: unknown; rawResponse: unknown }
> {
  const id = Number(nhanhOrderId);
  if (!Number.isFinite(id) || id <= 0) {
    return {
      ok: false,
      error: "Mã đơn Nhanh không hợp lệ.",
      rawRequest: null,
      rawResponse: null,
    };
  }
  const goc = buildNhanhV3Payload(input) as Record<string, unknown> & {
    info?: Record<string, unknown>;
  };
  const request = { ...goc, info: { ...(goc.info ?? {}), id } };
  try {
    const j = (await postV3("/order/edit", request, cred)) as {
      code?: number;
      messages?: unknown;
    } | null;
    if (j?.code === 1) return { ok: true, rawRequest: request, rawResponse: j };
    console.error(
      `[nhanh] order/edit ${id} lỗi: ${JSON.stringify(j)?.slice(0, 800)}`,
    );
    const msg = j?.messages ?? "không rõ nguyên nhân";
    return {
      ok: false,
      error: `Nhanh từ chối sửa đơn: ${typeof msg === "string" ? msg : JSON.stringify(msg)}`,
      rawRequest: request,
      rawResponse: j,
    };
  } catch (e) {
    return {
      ok: false,
      error:
        "Mất kết nối tới Nhanh giữa chừng — mở đơn trên Nhanh kiểm xem đã đổi chưa rồi thử lại.",
      rawRequest: request,
      rawResponse: { error: String(e) },
    };
  }
}

/**
 * GHI CHÚ NỘI BỘ đơn Nhanh (02/11/2026 — chủ: thêm ô ghi chú nội bộ dưới "Ghi chú nhanh", ghi vào đơn
 * Nhanh). `/order/edit` chỉ gửi `info.id` + `info.privateDescription` (cùng kiểu sửa lẻ đã kiểm thật với
 * tagIds / customerShipFee). Không tin code 1: đọc lại đơn, ghi chú mới phải nằm trong privateDescription.
 */
export async function ghiChuNoiBoNhanh(
  nhanhOrderId: string,
  noiDungMoi: string,
  cred: NhanhCred,
): Promise<{ ok: true; ghiChu: string } | { ok: false; loi: string }> {
  const id = Number(nhanhOrderId);
  if (!Number.isFinite(id) || id <= 0) return { ok: false, loi: "Mã đơn Nhanh không hợp lệ." };
  try {
    const j = (await postV3("/order/edit", { info: { id, privateDescription: noiDungMoi } }, cred)) as {
      code?: number;
      messages?: unknown;
    } | null;
    if (j?.code !== 1) {
      console.error(`[nhanh] ghi chú nội bộ ${id} lỗi: ${JSON.stringify(j)?.slice(0, 500)}`);
      const m = j?.messages ?? "không rõ nguyên nhân";
      return { ok: false, loi: `Nhanh từ chối: ${typeof m === "string" ? m : JSON.stringify(m)}` };
    }
    const lai = await docDonNhanhTheoId(nhanhOrderId, cred);
    const info = ((lai?.raw as Record<string, unknown> | undefined)?.info ?? {}) as Record<string, unknown>;
    const thuc = String(info.privateDescription ?? "");
    if (thuc.trim() !== noiDungMoi.trim()) {
      return { ok: false, loi: "Nhanh báo đã nhận nhưng đọc lại đơn chưa thấy ghi chú mới — mở đơn trên Nhanh kiểm tra." };
    }
    return { ok: true, ghiChu: thuc };
  } catch {
    return { ok: false, loi: "Mất kết nối tới Nhanh — mở đơn trên Nhanh kiểm xem đã có ghi chú chưa rồi thử lại." };
  }
}
