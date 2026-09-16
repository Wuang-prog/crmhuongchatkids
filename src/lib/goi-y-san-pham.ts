import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";

/**
 * Gợi ý tên sản phẩm cho form đơn tái mua = mọi tên đã từng ghi trong job.
 *
 * 16/09/2026 — trước đây trang khách chạy `select distinct product from leads where
 * project_id` MỖI lần mở (14ms, quét 23k dòng; pg_stat_statements xếp trong top 5 theo
 * tổng thời gian). Danh sách này đổi vài lần một tuần, nên cache 2 phút theo job: tên
 * mới gõ vào chậm nhất 2 phút mới lên gợi ý — không ai để ý, còn 14ms × mọi lần mở
 * khách thì ai cũng chịu.
 */
const HAN_MS = 2 * 60 * 1000;
const cache = new Map<number, { at: number; ds: string[] }>();

export async function goiYSanPhamCuaJob(projectId: number): Promise<string[]> {
  const c = cache.get(projectId);
  if (c && Date.now() - c.at < HAN_MS) return c.ds;
  const rows = await db
    .selectDistinct({ p: leads.product })
    .from(leads)
    .where(and(eq(leads.projectId, projectId), isNotNull(leads.product)));
  const ds = [
    ...new Set(rows.map((r) => (r.p ?? "").trim()).filter((p) => p !== "")),
  ].sort();
  cache.set(projectId, { at: Date.now(), ds });
  return ds;
}
