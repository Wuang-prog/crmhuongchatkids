import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { nhanhLocations, shippingOrders } from "@/db/schema";
import { resolveVnProvince } from "@/lib/geo-vn";

/**
 * Tỉnh/thành của 1 lead để đưa vào user_data.ct/st của CAPI (nâng EMQ).
 *
 * Thứ tự ƯU TIÊN — nguồn chắc chắn trước, đoán sau:
 *   1. cityId trên ĐƠN GIAO gần nhất (sale chọn Tỉnh/Huyện/Xã từ picker `nhanh_locations`
 *      → là ID hành chính thật, không phải chuỗi gõ tay) → tra tên tỉnh trong bảng đó.
 *   2. Địa chỉ giao ghi trên đơn (đã được sale sửa cho đúng để giao hàng được).
 *   3. `leads.address` — chuỗi tự do từ landing, hay thiếu/sai nhất nên để cuối.
 * Không nguồn nào ra tỉnh hợp lệ → null → sendCapiEvent bỏ luôn field ct/st.
 */
export async function resolveLeadProvince(lead: {
  id: number;
  address: string | null;
}): Promise<string | null> {
  const [order] = await db
    .select({
      rawRequest: shippingOrders.rawRequest,
      rawResponse: shippingOrders.rawResponse,
      customerAddress: shippingOrders.customerAddress,
    })
    .from(shippingOrders)
    .where(eq(shippingOrders.leadId, lead.id))
    .orderBy(desc(shippingOrders.createdAt))
    .limit(1);

  // Đơn CRM lên (v3) giữ cityId ở raw_request.shippingAddress; đơn kéo về từ Nhanh giữ ở
  // raw_response. Nhanh gửi 0 khi thiếu địa giới → coi như không có.
  const cityId =
    pickCityId(order?.rawRequest) ?? pickCityId(order?.rawResponse) ?? null;

  let cityName: string | null = null;
  if (cityId) {
    const loc = await db.query.nhanhLocations.findFirst({
      where: eq(nhanhLocations.cityId, cityId),
      columns: { location: true },
    });
    // location = "Xã…, Huyện…, Tỉnh…" → phần CUỐI là tỉnh/thành.
    const parts = loc?.location.split(",").map((s) => s.trim());
    cityName = parts?.[parts.length - 1] ?? null;
  }

  for (const candidate of [cityName, order?.customerAddress, lead.address]) {
    const province = resolveVnProvince(candidate);
    if (province) return province;
  }
  return null;
}

function pickCityId(raw: unknown): number | null {
  if (!raw || typeof raw !== "object") return null;
  const addr = (raw as Record<string, unknown>).shippingAddress;
  if (!addr || typeof addr !== "object") return null;
  const n = Number((addr as Record<string, unknown>).cityId);
  return Number.isFinite(n) && n > 0 ? n : null;
}
