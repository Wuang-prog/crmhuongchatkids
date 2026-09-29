import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { postV3, type NhanhCred } from "@/lib/nhanh";
import { chonNguonPage, type NguonNhanh } from "@/lib/nguon-page";

/**
 * DANH SÁCH NGUỒN ĐƠN THẬT CỦA NHANH (API v3 /order/source), nhớ 1 giờ theo businessId.
 * Chỉ nguồn đang dùng (status 1). Lỗi → danh sách rỗng (đơn đi nguồn cũ, không chặn).
 */
const g = globalThis as { __nguonNhanh?: Map<string, { luc: number; ds: NguonNhanh[] }> };
const nho = (g.__nguonNhanh ??= new Map());

export async function layDsNguonNhanh(cred: NhanhCred): Promise<NguonNhanh[]> {
  const cu = nho.get(cred.businessId);
  if (cu && Date.now() - cu.luc < 3600_000) return cu.ds;
  const ds: NguonNhanh[] = [];
  try {
    let next: unknown;
    for (let i = 0; i < 5; i++) {
      const j = (await postV3(
        "/order/source",
        { paginator: { size: 100, ...(next ? { next } : {}) } },
        cred,
      )) as { code?: number; data?: { id: number; name: string; status: number }[]; paginator?: { next?: unknown } };
      if (j?.code !== 1 || !Array.isArray(j.data)) break;
      for (const s of j.data) if (Number(s.status) === 1) ds.push({ id: Number(s.id), ten: String(s.name) });
      next = j.paginator?.next;
      if (!next) break;
    }
  } catch (e) {
    console.error("[nguon-page] lấy nguồn Nhanh lỗi", (e as Error).message);
  }
  if (ds.length > 0) nho.set(cred.businessId, { luc: Date.now(), ds });
  return ds;
}

/**
 * Nguồn cho đơn lên TỪ HỘP THƯ của một khách: page của hội thoại gần nhất (có gắn tiền tố),
 * ads = hội thoại có mã quảng cáo, cũ = cùng SĐT đã có đơn giao thành công.
 */
export async function nguonHopThuCuaKhach(
  leadId: number,
  cred: NhanhCred,
): Promise<{ chon: NguonNhanh; bienThe: NguonNhanh[] } | null> {
  const r = await db.execute<{ tien_to: string | null; la_ads: boolean; la_cu: boolean }>(sql`
    select ca.nguon_nhanh as tien_to,
           coalesce(array_length(c.quang_cao_ids, 1), 0) > 0 as la_ads,
           (l.tong_mua > 0 or exists (
              select 1 from shipping_orders s where s.lead_id = l.id and s.status = 'da_giao')) as la_cu
    from leads l
    join conversations c on c.lead_id = l.id
    join channel_accounts ca on ca.id = c.channel_account_id
    where l.id = ${leadId} and ca.nguon_nhanh is not null
    order by c.tin_cuoi_at desc nulls last
    limit 1`);
  const d = r.rows[0];
  if (!d) return null;
  const ds = await layDsNguonNhanh(cred);
  return chonNguonPage(d.tien_to, Boolean(d.la_ads), Boolean(d.la_cu), ds);
}
