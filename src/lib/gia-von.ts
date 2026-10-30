import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

// ════════════════════════════════════════════════════════════════════════════
// GIÁ VỐN ADMIN CHỈNH TAY (30/10/2026, migration 0092). Theo cửa hàng Nhanh + mã SP Nhanh; có giá sửa tay
// thì THẮNG giá vốn Nhanh (prices.avgCost / import) ở tab Kho và lợi nhuận Shopee. Chỉ admin xem / sửa —
// chỗ hiển thị tự kiểm vai trò (kho/page.tsx), action sửa kiểm ở máy chủ (kho/actions.ts suaGiaVon).
// ════════════════════════════════════════════════════════════════════════════

export type GiaVonSua = { giaVon: number; boi: string | null; luc: string };

/** Giá vốn sửa tay của một cửa hàng: nhanhId → giá. */
export async function giaVonSuaCuaHang(khoa: string): Promise<Map<number, GiaVonSua>> {
  const r = await db.execute<{ nhanh_id: number; gia_von: string; boi: string | null; luc: string }>(sql`
    select g.nhanh_id, g.gia_von, u.display_name as boi, g.updated_at as luc
    from gia_von_sua g left join users u on u.id = g.updated_by
    where g.business_id = ${khoa}`);
  return new Map(r.rows.map((x) => [Number(x.nhanh_id), { giaVon: Number(x.gia_von), boi: x.boi, luc: new Date(x.luc).toISOString() }]));
}

/** Ghi (giaVon số) hoặc xoá (null → về giá Nhanh). Trả giá sửa tay cũ (null = trước đó chưa sửa). */
export async function ghiGiaVonSua(khoa: string, nhanhId: number, giaVon: number | null, userId: number): Promise<number | null> {
  const cu = await db.execute<{ gia_von: string }>(sql`select gia_von from gia_von_sua where business_id = ${khoa} and nhanh_id = ${nhanhId}`);
  if (giaVon == null) {
    await db.execute(sql`delete from gia_von_sua where business_id = ${khoa} and nhanh_id = ${nhanhId}`);
  } else {
    await db.execute(sql`
      insert into gia_von_sua (business_id, nhanh_id, gia_von, updated_by, updated_at)
      values (${khoa}, ${nhanhId}, ${giaVon}, ${userId}, now())
      on conflict (business_id, nhanh_id) do update set gia_von = excluded.gia_von, updated_by = excluded.updated_by, updated_at = now()`);
  }
  return cu.rows[0] ? Number(cu.rows[0].gia_von) : null;
}
