import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { hangThanhVienCauHinh, leads } from "@/db/schema";
import { chuanHoaDsHang, HANG_TV_MAC_DINH, type HangTv } from "@/lib/hang-thanh-vien";

// Danh sách hạng thành viên admin đã lưu (1 dòng id = 1). Cache 60s trên globalThis — trang
// nào cũng đọc (layout nạp cho nhãn hạng), không cần hỏi CSDL mỗi lần.
const g = globalThis as unknown as { __hangTv?: { luc: number; ds: HangTv[] } };

export async function layDsHangTv(): Promise<HangTv[]> {
  if (g.__hangTv && Date.now() - g.__hangTv.luc < 60_000) return g.__hangTv.ds;
  let ds = HANG_TV_MAC_DINH;
  try {
    const row = await db.query.hangThanhVienCauHinh.findFirst();
    const c = row ? chuanHoaDsHang(row.ds) : null;
    if (c?.ok) ds = c.ds;
  } catch (e) {
    console.error("[hang-tv] đọc cấu hình lỗi — dùng mặc định", e);
  }
  g.__hangTv = { luc: Date.now(), ds };
  return ds;
}

export async function luuDsHangTv(ds: HangTv[], userId: number): Promise<void> {
  await db
    .insert(hangThanhVienCauHinh)
    .values({ id: 1, ds, capNhatBoi: userId })
    .onConflictDoUpdate({
      target: hangThanhVienCauHinh.id,
      set: { ds, capNhatBoi: userId, capNhatLuc: new Date() },
    });
  g.__hangTv = { luc: Date.now(), ds };
}

/**
 * Biểu thức SQL cùng nghĩa `tongHieuLuc()` — lọc / đếm theo hạng có tính cả nâng hạng tay:
 * greatest(tong_mua, ngưỡng của hạng ghi đè). So với ngưỡng như tong_mua thường.
 */
export function tongHieuLucSql(ds: HangTv[]): SQL {
  const nhanh = ds.map((h) => sql`when ${h.khoa} then ${h.tu}::bigint`);
  return sql`greatest(${leads.tongMua}, case ${leads.hangTvGhiDe} ${sql.join(nhanh, sql` `)} else 0 end)`;
}
