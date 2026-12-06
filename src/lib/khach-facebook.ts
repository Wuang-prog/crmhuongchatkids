import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

// ════════════════════════════════════════════════════════════════════════════
// TỪ SĐT KHÁCH → CUỘC TRÒ CHUYỆN FACEBOOK (06/12/2026 — chủ: "khách mua theo sản phẩm có SĐT, tra SĐT đó
// trên Meta Business rồi trỏ đúng về khách"). Meta KHÔNG cho tìm người theo SĐT (cả Business Suite lẫn
// API) → dò trong dữ liệu CRM:
//   1. Hội thoại Facebook/Instagram đã NỐI vào hồ sơ cùng 9 số cuối SĐT (đo 06/12: 4.395/5.607 khách đã mua).
//   2. Chưa nối → hội thoại có tin KHÁCH gõ đúng số đó (thêm ~73 khách). Quét 5 triệu tin ~2–3 giây → chỉ chạy
//      lúc bấm nút, không chạy khi tải trang. KHÔNG tự nối hội thoại vào hồ sơ (có thể là người nhắn hộ).
// Mở hội thoại: lib/mo-facebook.ts (Hộp thư Business, Facebook từ chối → Pancake, vẫn đúng khách).
// ════════════════════════════════════════════════════════════════════════════

const d9Sql = sql.raw(`right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9)`);

export const duoi9 = (phone: string | null | undefined) => {
  const d = (phone ?? "").replace(/\D/g, "").slice(-9);
  return /^[35789]\d{8}$/.test(d) ? d : null;
};

/** Hội thoại Facebook/Instagram (mới nhất) đã nối vào hồ sơ có cùng 9 số cuối SĐT, theo từng SĐT. */
export async function hoiThoaiFbDaNoi(projectId: number, ds9: string[]): Promise<Map<string, number>> {
  const ra = new Map<string, number>();
  const ds = [...new Set(ds9.filter((d) => /^\d{9}$/.test(d)))];
  if (!ds.length) return ra;
  const r = await db.execute<{ d9: string; id: number }>(sql`
    select distinct on (d9) ${d9Sql} as d9, c.id
    from leads l
    join conversations c on c.lead_id = l.id
    join channel_accounts ca on ca.id = c.channel_account_id
    where l.project_id = ${projectId} and ${d9Sql} in (${sql.join(ds.map((d) => sql`${d}`), sql`, `)})
      and c.project_id = ${projectId} and ca.kenh in ('facebook', 'instagram') and c.khach_external_id is not null
    order by d9, c.tin_cuoi_at desc nulls last`);
  for (const x of r.rows) ra.set(x.d9, Number(x.id));
  return ra;
}

/** Hội thoại Facebook/Instagram có tin KHÁCH gõ đúng SĐT này (mới nhất). Chậm (~2–3 giây) — chỉ gọi khi bấm. */
export async function hoiThoaiFbQuaTin(projectId: number, d9: string): Promise<number | null> {
  if (!/^[35789]\d{8}$/.test(d9)) return null;
  const mau = `(^|[^0-9])(\\+?84|0)${d9}($|[^0-9])`;
  const r = await db.execute<{ id: number }>(sql`
    select c.id
    from conversation_messages cm
    join conversations c on c.id = cm.conversation_id
    join channel_accounts ca on ca.id = c.channel_account_id
    where c.project_id = ${projectId} and ca.kenh in ('facebook', 'instagram') and c.khach_external_id is not null
      and cm.tu_khach and cm.noi_dung like ${`%${d9.slice(-3)}%`}
      and regexp_replace(cm.noi_dung, '([0-9])[[:space:].-]+(?=[0-9])', '\\1', 'g') ~ ${mau}
    order by c.tin_cuoi_at desc nulls last
    limit 1`);
  return r.rows[0] ? Number(r.rows[0].id) : null;
}
