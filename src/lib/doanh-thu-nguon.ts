import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { canSeeWholesale } from "@/lib/wholesale";
import { tienHangDonSql } from "@/lib/tien-hang-don";

// ════════════════════════════════════════════════════════════════════════════
// DOANH THU THEO NGUỒN ĐƠN NHANH (14/10/2026 — chủ: "bên HC COS trên Nhanh có những nguồn đơn
// CSKH, SHOPEE, COS ADS, Facebook HC (bỏ chị Duyên). Hãy chia rõ tất cả nguồn đơn ra, chia doanh
// thu"). Nguồn = đúng chữ Nhanh đang ghi trên đơn: dòng v3 `channel.trafficSource` → cột đọc lại
// `nhanh_traffic_source` → bản CRM gửi `raw_request.channel.sourceName`. Đơn gõ tay trên Nhanh
// không chọn nguồn → "Chưa chọn nguồn". Nguồn chủ bảo bỏ (NGUON_GOP_KHAC) gộp vào "Khác".
// Cùng luật doanh thu: tiền hàng đơn LÊN trong kỳ, trừ huỷ/hoàn/thất bại.
// ════════════════════════════════════════════════════════════════════════════

export const CHUA_CHON_NGUON = "Chưa chọn nguồn";
/**
 * NGUỒN UPSALE (16/11/2026 — chủ: đơn web resale upsale thêm vẫn đi MỘT đơn Nhanh nguồn Web, nhưng phải tách hai nguồn để tính
 * lương). Phần tiền các dòng sale đánh dấu Upsale (shipping_orders.tien_upsale) tách khỏi nguồn của đơn thành dòng riêng này;
 * nguồn gốc (Web) chỉ còn phần hàng web. Số đơn của nguồn gốc giữ nguyên (vẫn một đơn).
 */
export const NGUON_UPSALE = "Upsale (đơn web)";
/** Nguồn không theo dõi riêng (chủ 14/10/2026: "bỏ chị Duyên") — gộp vào "Khác". */
const NGUON_GOP_KHAC = ["chị duyên"];

export const NGUON_SQL = sql`coalesce(
  nullif(btrim(s.raw_response->'channel'->>'trafficSource'), ''),
  nullif(btrim(s.nhanh_traffic_source), ''),
  nullif(btrim(s.raw_response->'channel'->'trafficSource'->>'name'), ''),
  nullif(btrim(s.raw_request->'channel'->>'sourceName'), ''),
  ${CHUA_CHON_NGUON})`;

export type DongNguon = {
  nguon: string;
  soDon: number;
  doanhThu: number;
  soDonTruoc: number;
  doanhThuTruoc: number;
  huyHoan: number;
};

export async function doanhThuTheoNguon(
  projectId: number,
  ky: { from: Date; to: Date },
  kyTruoc: { from: Date; to: Date },
  user: Pick<User, "role">,
): Promise<DongNguon[]> {
  const anSi = canSeeWholesale(user)
    ? sql``
    : sql`and not exists (select 1 from leads wl where wl.id = s.lead_id and wl.wholesale = true)`;
  const r = await db.execute<{ nguon: string; so_don: number; dt: string; so_don_t: number; dt_t: string; huy: number }>(sql`
    with g as (
      select ${NGUON_SQL} as nguon, s.status::text as st, s.created_at, ${tienHangDonSql("s")} as tien, coalesce(s.tien_upsale, 0) as up
      from shipping_orders s
      where s.project_id = ${projectId} and s.nhanh_order_id is not null and s.is_mock = false
        and s.created_at >= ${kyTruoc.from} and s.created_at <= ${ky.to} ${anSi}
    ),
    d as (
      -- Upsale không vượt tiền hàng (đơn bị sửa bớt trên Nhanh sau khi lên).
      select nguon, st, created_at, tien - least(up, greatest(tien, 0)) as tien from g
      union all
      select ${NGUON_UPSALE}, st, created_at, least(up, greatest(tien, 0)) from g where up > 0
    )
    select case when lower(nguon) in (${sql.join(NGUON_GOP_KHAC.map((x) => sql`${x}`), sql`, `)}) then 'Khác' else nguon end as nguon,
           (count(*) filter (where created_at >= ${ky.from} and st not in ('huy', 'tra_hang')))::int as so_don,
           coalesce(sum(tien) filter (where created_at >= ${ky.from} and st not in ('huy', 'tra_hang')), 0) as dt,
           (count(*) filter (where created_at < ${ky.from} and created_at >= ${kyTruoc.from} and created_at <= ${kyTruoc.to} and st not in ('huy', 'tra_hang')))::int as so_don_t,
           coalesce(sum(tien) filter (where created_at < ${ky.from} and created_at >= ${kyTruoc.from} and created_at <= ${kyTruoc.to} and st not in ('huy', 'tra_hang')), 0) as dt_t,
           (count(*) filter (where created_at >= ${ky.from} and st in ('huy', 'tra_hang')))::int as huy
    from d group by 1`);
  return r.rows
    .map((x) => ({
      nguon: x.nguon,
      soDon: Number(x.so_don),
      doanhThu: Number(x.dt) || 0,
      soDonTruoc: Number(x.so_don_t),
      doanhThuTruoc: Number(x.dt_t) || 0,
      huyHoan: Number(x.huy),
    }))
    .filter((x) => x.soDon > 0 || x.huyHoan > 0 || x.soDonTruoc > 0)
    .sort((a, b) => (a.nguon === CHUA_CHON_NGUON ? 1 : 0) - (b.nguon === CHUA_CHON_NGUON ? 1 : 0) || b.doanhThu - a.doanhThu);
}
