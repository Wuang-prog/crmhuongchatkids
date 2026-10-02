import "server-only";
import { asc, sql } from "drizzle-orm";
import { db } from "@/db";
import { nhanhDiaGioiV2 } from "@/db/schema";
import { isNhanhV3Configured, postV3 } from "@/lib/nhanh";
import type { TinhV2 } from "@/lib/do-dia-gioi-v2";

/**
 * ĐỊA CHỈ 2 CẤP — bộ mã Nhanh locationVersion "v2" (02/10/2026). Danh mục địa giới dùng
 * chung mọi cửa hàng nên lấy bằng tài khoản Nhanh chung. Một lượt ≈ 35 lần gọi (34 tỉnh +
 * danh sách tỉnh), ~6 giây. Đồng bộ khi bảng trống hoặc cũ hơn 7 ngày (cron SP gọi
 * `dongBoDiaGioiV2NeuCu`); lỗi giữa chừng thì GIỮ dữ liệu cũ.
 */
type DongNhanh = { id?: unknown; name?: unknown };

async function lay(filters: Record<string, unknown>): Promise<DongNhanh[] | null> {
  const j = (await postV3("/shipping/location", { filters })) as { code?: number; data?: unknown } | null;
  return j?.code === 1 && Array.isArray(j.data) ? (j.data as DongNhanh[]) : null;
}

export async function dongBoDiaGioiV2(): Promise<{ ok: boolean; soTinh: number; soXa: number; loi?: string }> {
  if (!isNhanhV3Configured()) return { ok: false, soTinh: 0, soXa: 0, loi: "Chưa cấu hình Nhanh v3" };
  const tinh = await lay({ locationVersion: "v2", type: "CITY" });
  if (!tinh || tinh.length === 0) return { ok: false, soTinh: 0, soXa: 0, loi: "Nhanh không trả danh sách tỉnh v2" };
  const dong: { wardId: number; ward: string; cityId: number; city: string }[] = [];
  for (const t of tinh) {
    const cityId = Number(t.id);
    const city = String(t.name ?? "").trim();
    if (!Number.isInteger(cityId) || !city) continue;
    const xa = await lay({ locationVersion: "v2", type: "WARD", parentId: cityId });
    if (!xa) return { ok: false, soTinh: tinh.length, soXa: dong.length, loi: `Nhanh lỗi khi lấy phường/xã của ${city}` };
    for (const x of xa) {
      const wardId = Number(x.id);
      const ward = String(x.name ?? "").trim();
      if (Number.isInteger(wardId) && ward) dong.push({ wardId, ward, cityId, city });
    }
  }
  if (dong.length < 1000) return { ok: false, soTinh: tinh.length, soXa: dong.length, loi: "Danh sách phường/xã v2 quá ít — bỏ qua" };
  const bayGio = new Date();
  await db.transaction(async (tx) => {
    for (let i = 0; i < dong.length; i += 500) {
      await tx
        .insert(nhanhDiaGioiV2)
        .values(dong.slice(i, i + 500).map((d) => ({ ...d, syncedAt: bayGio })))
        .onConflictDoUpdate({
          target: nhanhDiaGioiV2.wardId,
          set: { ward: sql`excluded.ward`, cityId: sql`excluded.city_id`, city: sql`excluded.city`, syncedAt: sql`excluded.synced_at` },
        });
    }
    // Xã không còn trong danh mục Nhanh → bỏ (chỉ khi đã lấy đủ cả lượt).
    await tx.delete(nhanhDiaGioiV2).where(sql`${nhanhDiaGioiV2.syncedAt} < ${bayGio}`);
  });
  cache = null;
  return { ok: true, soTinh: tinh.length, soXa: dong.length };
}

export async function dongBoDiaGioiV2NeuCu(): Promise<void> {
  const r = await db.execute<{ moi: string | null }>(sql`select max(synced_at) as moi from nhanh_dia_gioi_v2`);
  const moi = r.rows[0]?.moi ? new Date(r.rows[0].moi).getTime() : 0;
  if (Date.now() - moi > 7 * 86_400_000) await dongBoDiaGioiV2();
}

let cache: { luc: number; cay: TinhV2[] } | null = null;

/** Cây Tỉnh → Phường/Xã (2 cấp). Bảng trống → đồng bộ ngay một lần. */
export async function docCayDiaGioiV2(): Promise<TinhV2[]> {
  if (cache && Date.now() - cache.luc < 60 * 60_000) return cache.cay;
  let rows = await db.select().from(nhanhDiaGioiV2).orderBy(asc(nhanhDiaGioiV2.city), asc(nhanhDiaGioiV2.ward));
  if (rows.length === 0) {
    await dongBoDiaGioiV2();
    rows = await db.select().from(nhanhDiaGioiV2).orderBy(asc(nhanhDiaGioiV2.city), asc(nhanhDiaGioiV2.ward));
  }
  const theo = new Map<number, TinhV2>();
  for (const r of rows) {
    const t = theo.get(r.cityId) ?? { cityId: r.cityId, city: r.city, wards: [] };
    t.wards.push({ wardId: r.wardId, ward: r.ward });
    theo.set(r.cityId, t);
  }
  // Hà Nội, Hồ Chí Minh lên đầu như Nhanh; còn lại theo tên.
  const dau = ["Hà Nội", "Hồ Chí Minh", "Đà Nẵng", "Hải Phòng"];
  const cay = [...theo.values()].sort((a, b) => {
    const ia = dau.indexOf(a.city);
    const ib = dau.indexOf(b.city);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a.city.localeCompare(b.city, "vi");
  });
  if (cay.length > 0) cache = { luc: Date.now(), cay };
  return cay;
}

/** Kiểm ở máy chủ: phường/xã có thật và thuộc đúng tỉnh. */
export async function xaV2HopLe(cityId: number, wardId: number): Promise<{ city: string; ward: string } | null> {
  const r = await db.execute<{ city: string; ward: string }>(
    sql`select city, ward from nhanh_dia_gioi_v2 where ward_id = ${wardId} and city_id = ${cityId}`,
  );
  return r.rows[0] ?? null;
}
