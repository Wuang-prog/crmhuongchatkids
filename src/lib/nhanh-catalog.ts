import "server-only";
import { asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { nhanhLocations, nhanhProducts } from "@/db/schema";

// Đọc danh mục Nhanh ĐÃ SYNC sẵn trong DB (nhanh_products / nhanh_locations) cho các
// picker lúc lên đơn. THUẦN ĐỌC DB — KHÔNG gọi API Nhanh. Chuẩn bị cho v3 order/add (cần
// productId + city/district/wardId) đồng thời cải thiện v2 (điền địa giới + chọn mã SP thật).

export type ProductPick = {
  nhanhId: number;
  code: string | null;
  name: string;
  price: number | null;
  remain: number | null;
};

/** Danh mục SP để chọn khi lên đơn: còn hàng lên trước, rồi theo tên. Giới hạn gọn. */
export async function getNhanhProductPicks(): Promise<ProductPick[]> {
  const rows = await db
    .select({
      nhanhId: nhanhProducts.nhanhId,
      code: nhanhProducts.code,
      name: nhanhProducts.name,
      price: nhanhProducts.price,
      remain: nhanhProducts.remain,
    })
    .from(nhanhProducts)
    .where(eq(nhanhProducts.active, true))
    // còn hàng (remain>0) lên đầu; trong mỗi nhóm theo tên
    .orderBy(desc(sql`(${nhanhProducts.remain} > 0)`), asc(nhanhProducts.name))
    .limit(500);
  return rows;
}

export type CityNode = {
  cityId: number;
  city: string;
  districts: {
    districtId: number;
    district: string;
    wards: { wardId: number; ward: string }[];
  }[];
};

/**
 * Cây địa giới Tỉnh → Quận → Phường từ nhanh_locations (location = "Phường, Quận, Tỉnh").
 * Tách chuỗi 1 lần dựng cây cho picker cascading. 657 dòng → rẻ, cache theo request.
 */
export async function getNhanhLocationTree(): Promise<CityNode[]> {
  const rows = await db
    .select({
      cityId: nhanhLocations.cityId,
      districtId: nhanhLocations.districtId,
      wardId: nhanhLocations.wardId,
      location: nhanhLocations.location,
    })
    .from(nhanhLocations)
    .orderBy(asc(nhanhLocations.location));

  const cities = new Map<number, CityNode>();
  for (const r of rows) {
    // "Phường Nghĩa Đô, Quận Cầu Giấy, Hà Nội" → [ward, district, city]
    const parts = r.location.split(",").map((s) => s.trim());
    const ward = parts[0] ?? "";
    const district = parts[1] ?? "";
    const city = parts[2] ?? parts[parts.length - 1] ?? "";

    let cnode = cities.get(r.cityId);
    if (!cnode) {
      cnode = { cityId: r.cityId, city, districts: [] };
      cities.set(r.cityId, cnode);
    }
    let dnode = cnode.districts.find((d) => d.districtId === r.districtId);
    if (!dnode) {
      dnode = { districtId: r.districtId, district, wards: [] };
      cnode.districts.push(dnode);
    }
    if (!dnode.wards.some((w) => w.wardId === r.wardId)) {
      dnode.wards.push({ wardId: r.wardId, ward });
    }
  }
  return [...cities.values()].sort((a, b) => a.city.localeCompare(b.city, "vi"));
}

/** Có danh mục SP đã sync chưa (để ẩn/hiện picker). */
export async function hasNhanhCatalog(): Promise<boolean> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(nhanhProducts)
    .where(eq(nhanhProducts.active, true));
  return (row?.n ?? 0) > 0;
}
