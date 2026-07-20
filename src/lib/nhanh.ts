// Client Nhanh.vn Open API (v3.0) cho tính năng "Lên đơn giao hàng".
//
// CHẾ ĐỘ MOCK: khi CHƯA cấu hình đủ env (NHANH_APP_ID / NHANH_ACCESS_TOKEN /
// NHANH_BUSINESS_ID) thì client KHÔNG gọi mạng — trả về đơn giả thành công để
// test toàn luồng UI. Cắm đủ env → tự chuyển sang gọi API thật.
//
// Tài liệu tham chiếu (v3.0, cập nhật 31/08/2025):
//   - OAuth lấy accessToken: POST https://pos.open.nhanh.vn/v3.0/app/getaccesstoken?appId=
//   - Thêm đơn:             POST https://pos.open.nhanh.vn/v3.0/order/add?appId=&businessId=
//   - Webhook trạng thái: xác thực bằng webhooksVerifyToken trong body.

import type { ShippingOrder } from "@/db/schema";

const NHANH_ORDER_ADD_URL = "https://pos.open.nhanh.vn/v3.0/order/add";

export type LocalShippingStatus = ShippingOrder["status"];

/** Input đã chuẩn hóa từ lead + form (chưa map sang tên field Nhanh). */
export type ShipOrderInput = {
  appOrderId: string; // mã đơn phía mình (dùng lead id)
  customerName: string;
  customerMobile: string;
  customerAddress: string | null;
  // Nhanh cần tỉnh/huyện/xã để chọn hãng vận; hiện CRM chỉ có địa chỉ tự do →
  // để trống, hàng đợi go-live sẽ tách địa chỉ hoặc để nhân viên chọn trong Nhanh.
  customerCityName?: string | null;
  customerDistrictName?: string | null;
  customerWardLocationName?: string | null;
  codMoney: number | null; // tiền thu hộ (mặc định = giá trị thật khi chốt)
  shipFee?: number | null;
  carrierId?: number | null;
  productList: { name: string; quantity: number; price: number | null }[];
  description?: string | null;
};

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

/** Map body của mình -> đúng tên field Nhanh v3 order/add. */
function toNhanhBody(input: ShipOrderInput): Record<string, unknown> {
  return {
    appOrderId: input.appOrderId,
    customerName: input.customerName,
    customerMobile: input.customerMobile,
    customerAddress: input.customerAddress ?? "",
    customerCityName: input.customerCityName ?? "",
    customerDistrictName: input.customerDistrictName ?? "",
    customerWardLocationName: input.customerWardLocationName ?? "",
    codMoney: input.codMoney ?? 0,
    shipFee: input.shipFee ?? 0,
    ...(input.carrierId ? { carrierId: input.carrierId } : {}),
    productList: input.productList.map((p) => ({
      name: p.name,
      quantity: p.quantity,
      price: p.price ?? 0,
    })),
    description: input.description ?? "",
  };
}

/**
 * Map mã trạng thái đơn của Nhanh -> nhóm trạng thái nội bộ.
 * LƯU Ý go-live: đối chiếu lại danh sách hằng số trạng thái trong docs Nhanh
 * (mục Đơn hàng / webhook) rồi hoàn thiện bảng này.
 */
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

/**
 * Tạo đơn giao. Mock khi chưa cấu hình env; KHÔNG bao giờ gọi mạng ở chế độ mock.
 */
export async function createShipOrder(
  input: ShipOrderInput,
): Promise<ShipOrderResult> {
  const rawRequest = toNhanhBody(input);

  // ----- MOCK -----
  if (isNhanhMock()) {
    const mockId = `MOCK-${input.appOrderId}-${(input.customerMobile || "0").slice(-4)}`;
    return {
      ok: true,
      isMock: true,
      nhanhOrderId: mockId,
      carrier: "MOCK Express",
      status: "cho_xac_nhan",
      rawRequest,
      rawResponse: {
        code: 1,
        mock: true,
        data: { orderId: mockId, appOrderId: input.appOrderId },
      },
    };
  }

  // ----- THẬT (chỉ chạy khi đã cắm đủ env) -----
  const appId = process.env.NHANH_APP_ID!;
  const businessId = process.env.NHANH_BUSINESS_ID!;
  const accessToken = process.env.NHANH_ACCESS_TOKEN!;
  const url = `${NHANH_ORDER_ADD_URL}?appId=${encodeURIComponent(appId)}&businessId=${encodeURIComponent(businessId)}`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(rawRequest),
    });
    const json: unknown = await res.json().catch(() => null);
    const j = (json ?? {}) as {
      code?: number;
      data?: { orderId?: string | number; carrierName?: string };
      messages?: unknown;
      errorCode?: unknown;
    };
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
