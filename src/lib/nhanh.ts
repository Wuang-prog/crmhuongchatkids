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

// ─── Danh mục (carrier / depot) — CACHE + MOCK; nối API thật khi có accessCode ───
export type NhanhCarrier = { id: number; name: string };
export type NhanhDepot = { id: number; name: string };

const MOCK_CARRIERS: NhanhCarrier[] = [
  { id: 12, name: "Tự vận chuyển" },
  { id: 6, name: "J&T Express" },
  { id: 1, name: "Giao Hàng Nhanh" },
  { id: 5, name: "Viettel Post" },
];
const MOCK_DEPOTS: NhanhDepot[] = [{ id: 0, name: "Kho mặc định" }];

// v2 trả data dạng OBJECT keyed theo id ({ "2": {...}, "5": {...} }) → Object.values.
function objValues<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") return Object.values(data as object) as T[];
  return [];
}

/** Danh sách hãng VC. Mock khi chưa cắm key; thật = POST /api/shipping/carrier. */
export async function getNhanhCarriers(): Promise<NhanhCarrier[]> {
  if (isNhanhMock()) return MOCK_CARRIERS;
  try {
    const j = (await postV2("/shipping/carrier", {})) as { data?: unknown };
    const list = objValues<NhanhCarrier>(j?.data).map((c) => ({
      id: c.id,
      name: c.name,
    }));
    if (!list.length) return MOCK_CARRIERS;
    return list.some((c) => c.id === 12)
      ? list
      : [{ id: 12, name: "Tự vận chuyển" }, ...list];
  } catch {
    return MOCK_CARRIERS;
  }
}

/** Danh sách kho. Mock khi chưa cắm key; thật = POST /api/store/depot. */
export async function getNhanhDepots(): Promise<NhanhDepot[]> {
  if (isNhanhMock()) return MOCK_DEPOTS;
  try {
    const j = (await postV2("/store/depot", {})) as { data?: unknown };
    const list = objValues<NhanhDepot>(j?.data).map((d) => ({
      id: d.id,
      name: d.name,
    }));
    return list.length ? list : MOCK_DEPOTS;
  } catch {
    return MOCK_DEPOTS;
  }
}

/** Map mã trạng thái đơn Nhanh -> nhóm nội bộ (đối chiếu lại khi go-live). */
export function mapNhanhStatus(raw: unknown): LocalShippingStatus {
  const s = String(raw ?? "").toLowerCase();
  const code = Number(raw);
  if (["success", "delivered", "completed"].includes(s) || code === 70)
    return "da_giao";
  if (["returning", "returned", "return"].includes(s) || [72, 73, 74].includes(code))
    return "tra_hang";
  if (["canceled", "cancelled", "aborted"].includes(s) || code === 60)
    return "huy";
  if (["shipping", "delivering", "transporting"].includes(s) || [54, 55, 56, 57, 58, 59].includes(code))
    return "dang_giao";
  if (["confirmed", "packing", "processing"].includes(s) || [42, 43].includes(code))
    return "da_xac_nhan";
  return "cho_xac_nhan";
}

/** Tạo đơn giao. Mock khi chưa cấu hình env; KHÔNG gọi mạng ở chế độ mock. */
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

  // ----- THẬT -----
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
