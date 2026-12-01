import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { chuanHoaTen, type DongNhanSu } from "@/lib/nhan-su-ban-hang";

/**
 * THẺ TÊN PANCAKE → NGƯỜI (01/12/2026, bảng điểm tuần + khách đang chờ). Nguồn: bảng nhân sự
 * (`nhan_su_ban_hang.the_pancake`, sửa ở trang Sale & CSKH). So khớp sau `chuanHoaTen` (NFC, bỏ
 * hoa/thường, gộp khoảng trắng) — "Thu huyền" / "Thu Huyền " là một.
 *
 * `cteMapThe(ds)` trả CTE `map_the(the, ns_id, ten, uid)` để nối với `unnest(c.nhan)` qua
 * `THE_CHUAN(x)`. Danh sách rỗng vẫn ra CTE hợp lệ (0 dòng).
 */
export const THE_CHUAN = (x: string) => sql.raw(`lower(btrim(regexp_replace(normalize(${x}, NFC), '\\s+', ' ', 'g')))`);

export function cteMapThe(ds: Pick<DongNhanSu, "id" | "ten" | "userId" | "thePancake">[]): SQL {
  const dong = ds.flatMap((d) =>
    [...new Set(d.thePancake.map(chuanHoaTen).filter(Boolean))].map(
      (t) => sql`(${t}::text, ${d.id}::int, ${d.ten}::text, ${d.userId ?? null}::int)`,
    ),
  );
  return dong.length
    ? sql`map_the(the, ns_id, ten, uid) as (values ${sql.join(dong, sql`, `)})`
    : sql`map_the(the, ns_id, ten, uid) as (select null::text, null::int, null::text, null::int where false)`;
}
