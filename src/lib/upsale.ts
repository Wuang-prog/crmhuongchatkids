import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

// ════════════════════════════════════════════════════════════════════════════
// UPSALE TRÊN ĐƠN WEB — phần CSDL (16/11/2026). Phần thuần + luật ở lib/upsale-thuan.ts.
// Đơn web của khách = hồ sơ `tu_web` chính là khách này HOẶC dòng phụ gộp vào khách này (gop_vao — khách cũ đặt web),
// còn hiệu lực (không xin gọi lại, không huỷ / xoá trong tab Đơn website), đặt trong 30 ngày.
// ════════════════════════════════════════════════════════════════════════════

export type DonWebDeUpsale = {
  leadId: number;
  ma: string;
  /** Tiền hàng khách đặt trên web (tạm tính − giảm), không gồm ship. null = đơn cũ không có chi tiết. */
  tienHang: number | null;
  sanPham: { ten: string; sl: number; gia: number }[];
};

export async function donWebDeUpsale(leadId: number): Promise<DonWebDeUpsale | null> {
  const r = await db.execute<{ id: number; ma: string | null; don: Record<string, unknown> | null }>(sql`
    select l.id, l.source_meta->>'web_ma' as ma, l.source_meta->'web_don' as don
    from leads l
    where (l.id = ${leadId} or l.gop_vao = ${leadId})
      and l.source_meta->>'tu_web' = 'true'
      and coalesce(l.source_meta->>'web_loai', 'quick') <> 'callback'
      and l.source_meta->'web_huy' is null and l.source_meta->'web_xoa' is null
      and l.created_at >= now() - interval '30 days'
    order by l.created_at desc
    limit 1`);
  const x = r.rows[0];
  if (!x) return null;
  const d = x.don ?? {};
  const so = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const sanPham = (Array.isArray(d.sanPham) ? d.sanPham : [])
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
    .map((p) => ({ ten: String(p.ten ?? ""), sl: so(p.sl), gia: so(p.gia) }));
  const tamTinh = d.tamTinh != null ? so(d.tamTinh) : sanPham.reduce((t, p) => t + p.gia * p.sl, 0);
  return {
    leadId: Number(x.id),
    ma: x.ma ?? "",
    tienHang: x.don ? Math.max(0, tamTinh - so(d.giam)) : null,
    sanPham,
  };
}
