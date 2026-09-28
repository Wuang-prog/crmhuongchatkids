import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * ẢNH GẦN ĐÂY (28/09/2026 — chủ gửi ảnh "Thư mục ảnh" của Pancake: "thêm mục gửi ảnh gần
 * đây"). Thư viện = ảnh SHOP đã gửi cho khách trong 60 ngày (ảnh sản phẩm, feedback,
 * hướng dẫn dùng…) — đo 28/09: 296 ảnh khác nhau, ảnh hay gửi nhất 2.484 lần. Link
 * content.pancake.vn là link BỀN (xem lib/media-tin.ts). Mới gửi gần nhất lên đầu.
 * Truy vấn ~1 giây trên 129 nghìn tin → nhớ đệm 10 phút mỗi job.
 */
export type AnhGanDay = { url: string; soLan: number; cuoi: string };

const NHO_MS = 10 * 60_000;
const nho = new Map<number, { luc: number; ds: AnhGanDay[] }>();

export async function layAnhGanDay(projectId: number): Promise<AnhGanDay[]> {
  const hit = nho.get(projectId);
  if (hit && Date.now() - hit.luc < NHO_MS) return hit.ds;
  const r = await db.execute<{ url: string; n: number; cuoi: string }>(sql`
    select a->>'url' as url, count(*)::int as n, max(m.gui_luc) as cuoi
    from conversation_messages m
    join conversations c on c.id = m.conversation_id
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(m.dinh_kem) = 'array' then m.dinh_kem else '[]'::jsonb end) a
    where c.project_id = ${projectId} and not m.tu_khach
      and m.gui_luc > now() - interval '60 days'
      and a->>'type' = 'photo' and a->>'url' like 'https://content.pancake.vn/%'
    group by 1
    order by max(m.gui_luc) desc
    limit 200`);
  const ds = r.rows.map((x) => ({
    url: x.url,
    soLan: Number(x.n),
    cuoi: new Date(x.cuoi).toISOString(),
  }));
  nho.set(projectId, { luc: Date.now(), ds });
  return ds;
}

/** Xoá đệm sau khi vừa gửi ảnh — ảnh vừa gửi nổi lên đầu ở lần mở sau. */
export function quenAnhGanDay(projectId: number) {
  nho.delete(projectId);
}
