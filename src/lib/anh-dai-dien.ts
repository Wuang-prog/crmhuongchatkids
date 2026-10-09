import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { decryptSecret } from "@/lib/crypto";
import { layAnhDaiDien, pancakeDangBiHan } from "@/lib/pancake";

// ════════════════════════════════════════════════════════════════════════════
// ẢNH ĐẠI DIỆN KHÁCH (09/10/2026, migration 0077 — chủ: "kéo cho tôi tất cả Avatar cá nhân
// của khách hàng"). Nguồn duy nhất có ảnh: hội thoại page qua Pancake (Nhanh không lưu ảnh).
// Đo 09/10: HCMAB 303.235 hội thoại, 22.637 gắn hồ sơ CRM; HC COS 11.291. Kéo MỌI hội thoại
// (chủ: "tiếp tục kéo tất cả"): có hồ sơ trước, mới nhất trước, vài chục ảnh mỗi lượt cron (Pancake hay chặn
// tần suất — lib/pancake.ts tự lùi khi bị chặn).
// ════════════════════════════════════════════════════════════════════════════

export async function keoAnhDaiDien(soToiDa: number, nganSachMs: number): Promise<{ hoi: number; coAnh: number }> {
  const t0 = Date.now();
  const r = await db.execute<{ id: number; psid: string; page_id: string; token_cipher: string | null }>(sql`
    select c.id, c.khach_external_id as psid, a.external_id as page_id, a.token_cipher
    from conversations c
    join channel_accounts a on a.id = c.channel_account_id
    where c.khach_avatar_luc is null
      and c.khach_external_id is not null and a.nha_cung_cap = 'pancake'
    -- 09/10/2026 ("tiếp tục kéo tất cả"): MỌI hội thoại — có hồ sơ CRM trước (migration 0078).
    order by (c.lead_id is null), c.tin_cuoi_at desc nulls last
    limit ${soToiDa}`);
  const token = new Map<string, string | null>();
  let hoi = 0;
  let coAnh = 0;
  for (const x of r.rows) {
    if (Date.now() - t0 > nganSachMs || pancakeDangBiHan() > 0) break;
    if (!token.has(x.page_id)) {
      let t: string | null = null;
      try {
        t = x.token_cipher ? decryptSecret(x.token_cipher) : null;
      } catch {
        t = null;
      }
      token.set(x.page_id, t);
    }
    const t = token.get(x.page_id);
    if (!t) {
      await db.execute(sql`update conversations set khach_avatar_luc = now() where id = ${x.id}`);
      continue;
    }
    const kq = await layAnhDaiDien(t, x.page_id, x.psid);
    hoi++;
    if ("loi" in kq) break; // bị chặn / lỗi mạng → để lượt sau
    await db.execute(sql`update conversations set khach_avatar = ${kq.url}, khach_avatar_luc = now() where id = ${x.id}`);
    if (kq.url) coAnh++;
    await new Promise((res) => setTimeout(res, 300));
  }
  return { hoi, coAnh };
}

/** Ảnh mới nhất theo hồ sơ khách (lead) — hội thoại gần nhất có ảnh. */
export async function anhTheoLead(leadIds: number[]): Promise<Map<number, string>> {
  const ids = [...new Set(leadIds)].filter(Number.isInteger);
  const ra = new Map<number, string>();
  if (ids.length === 0) return ra;
  const r = await db.execute<{ lead_id: number; url: string }>(sql`
    select distinct on (lead_id) lead_id, khach_avatar as url
    from conversations
    where lead_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}) and khach_avatar is not null
    order by lead_id, tin_cuoi_at desc nulls last`);
  for (const x of r.rows) ra.set(Number(x.lead_id), x.url);
  return ra;
}
