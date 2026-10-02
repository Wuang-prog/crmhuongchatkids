import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { nhanhDiaGioiMoi, nhanhLocations, nhanhProducts } from "@/db/schema";
import { boTienTo } from "@/lib/do-dia-gioi";

// Đọc danh mục Nhanh ĐÃ SYNC sẵn trong DB (nhanh_products / nhanh_locations) cho các
// picker lúc lên đơn. THUẦN ĐỌC DB — KHÔNG gọi API Nhanh. Chuẩn bị cho v3 order/add (cần
// productId + city/district/wardId) đồng thời cải thiện v2 (điền địa giới + chọn mã SP thật).
//
// CACHE TTL (per-lambda): danh mục đổi rất chậm (sync bằng script, ~ngày/lần) nhưng MỖI
// trang lead đã chốt đọc lại 274 SP + xử lý 657 dòng địa giới thành cây → phí CPU+DB lặp
// lại. Cache 5' cắt hẳn phần lặp đó. Không đụng logic tiền/dialog.

const CATALOG_TTL_MS = 5 * 60 * 1000;
// Theo cửa hàng Nhanh ("" = cửa hàng chung; businessId = cửa hàng riêng — 30/09/2026).
const productCaches = new Map<string, { at: number; data: ProductPick[] }>();
let locationCache: { at: number; data: CityNode[] } | null = null;

export type ProductPick = {
  nhanhId: number;
  code: string | null;
  name: string;
  price: number | null;
  remain: number | null;
  /** Khối lượng 1 đơn vị (gram) — hãng vận chuyển tính phí ship theo cân nặng. */
  weight: number | null;
};

/**
 * Danh mục SP để chọn khi lên đơn.
 *
 * 05/08/2026 — BỎ XẾP THEO TỒN KHO. Nhanh KHÔNG được dùng để quản lý kho (kho thật
 * nằm ngoài), nên cột `remain` chỉ là ảnh chụp một lần lúc sync và gần như luôn = 0:
 * 256/274 mã hiện "hết hàng". Xếp "còn hàng lên đầu" vì thế đẩy đúng những mã đang
 * bán thật xuống tận đáy danh sách 274 dòng → sale không tìm thấy mã, bỏ qua bước
 * chọn mã, và đơn sang Nhanh không có mã SP (kho phải dò sửa tay từng đơn).
 * Giờ xếp thuần theo TÊN. Tồn kho vẫn giữ trong bảng cho báo cáo /reports/product —
 * chỉ thôi dùng nó để quyết định thứ tự hay chặn lên đơn.
 */
export async function getNhanhProductPicks(
  /** Khoá cửa hàng của job (lib/nhanh-cred.ts `khoaCuaHang`). "" = cửa hàng chung. */
  cuaHang = "",
): Promise<ProductPick[]> {
  const productCache = productCaches.get(cuaHang);
  if (productCache && Date.now() - productCache.at < CATALOG_TTL_MS) {
    return productCache.data;
  }
  const rows = await db
    .select({
      nhanhId: nhanhProducts.nhanhId,
      code: nhanhProducts.code,
      name: nhanhProducts.name,
      price: nhanhProducts.price,
      remain: nhanhProducts.remain,
      weight: nhanhProducts.weight,
    })
    .from(nhanhProducts)
    .where(and(eq(nhanhProducts.active, true), eq(nhanhProducts.businessId, cuaHang)))
    .orderBy(asc(nhanhProducts.name))
    .limit(1000);
  productCaches.set(cuaHang, { at: Date.now(), data: rows });
  return rows;
}

export type CityNode = {
  cityId: number;
  city: string;
  districts: {
    districtId: number;
    district: string;
    wards: {
      wardId: number;
      ward: string;
      /** Tên xã/phường MỚI sau sáp nhập 01/07/2025 (nhiều thì nối " / "). */
      moi?: string;
      /** Tỉnh mới — CHỈ có khi khác tên tỉnh cũ (vd Hà Giang → Tuyên Quang). */
      tinhMoi?: string;
    }[];
  }[];
};

/**
 * Cây địa giới Tỉnh → Quận → Phường từ nhanh_locations (location = "Phường, Quận, Tỉnh").
 * Tách chuỗi 1 lần dựng cây cho picker cascading. 657 dòng → rẻ, cache theo request.
 */
export async function getNhanhLocationTree(): Promise<CityNode[]> {
  if (locationCache && Date.now() - locationCache.at < CATALOG_TTL_MS) {
    return locationCache.data;
  }
  const [rows, moiRows] = await Promise.all([
    db
      .select({
        cityId: nhanhLocations.cityId,
        districtId: nhanhLocations.districtId,
        wardId: nhanhLocations.wardId,
        location: nhanhLocations.location,
      })
      .from(nhanhLocations)
      .orderBy(asc(nhanhLocations.location)),
    // Tên MỚI sau sáp nhập (22/09/2026): khách đọc "Xã Phúc Thịnh, Hà Nội" (không huyện)
    // nên sale phải tìm được xã CŨ theo tên mới — xem lib/tim-xa.ts.
    db
      .select({
        wardId: nhanhDiaGioiMoi.wardId,
        xaMoi: nhanhDiaGioiMoi.xaMoi,
        tinhMoi: nhanhDiaGioiMoi.tinhMoi,
      })
      .from(nhanhDiaGioiMoi)
      .catch(() => [] as { wardId: number; xaMoi: string; tinhMoi: string }[]),
  ]);
  const moiTheoXa = new Map<number, { xa: string[]; tinh: string }>();
  for (const m of moiRows) {
    const cu = moiTheoXa.get(m.wardId);
    if (cu) cu.xa.push(m.xaMoi);
    else moiTheoXa.set(m.wardId, { xa: [m.xaMoi], tinh: m.tinhMoi });
  }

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
      const m = moiTheoXa.get(r.wardId);
      dnode.wards.push({
        wardId: r.wardId,
        ward,
        ...(m ? { moi: m.xa.join(" / ") } : {}),
        ...(m && boTienTo(m.tinh) !== boTienTo(city)
          ? { tinhMoi: m.tinh }
          : {}),
      });
    }
  }
  const tree = [...cities.values()].sort((a, b) =>
    a.city.localeCompare(b.city, "vi"),
  );
  locationCache = { at: Date.now(), data: tree };
  return tree;
}

/** Có danh mục SP đã sync chưa (để ẩn/hiện picker). */
export async function hasNhanhCatalog(cuaHang = ""): Promise<boolean> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(nhanhProducts)
    .where(and(eq(nhanhProducts.active, true), eq(nhanhProducts.businessId, cuaHang)));
  return (row?.n ?? 0) > 0;
}

/** Xoá bản nhớ danh mục SP — gọi ngay sau khi đồng bộ để mã mới hiện ra tức thì (02/10/2026). */
export function xoaCacheSanPham(): void {
  productCaches.clear();
}
