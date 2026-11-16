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

export type DonWebMo = DonWebDeUpsale & { luc: string; /** Đơn Nhanh khác của khách (cùng SĐT) đã lên sau đơn web này, còn hiệu lực — có thể đã xử lý. */ donDaLen: string | null };

/**
 * MỌI đơn web còn mở của khách (16/11/2026 — khách đặt web nhiều lần, sale gộp một đơn Nhanh): hồ sơ này + dòng phụ gộp vào, 30 ngày,
 * cũ trước. `donDaLen` để form gợi ý: đơn web đã có đơn Nhanh thì mặc định KHÔNG tích "Gộp".
 */
export async function dsDonWebMo(leadId: number): Promise<DonWebMo[]> {
  const r = await db.execute<{ id: number; ma: string | null; don: Record<string, unknown> | null; luc: string; da_len: string | null }>(sql`
    select l.id, l.source_meta->>'web_ma' as ma, l.source_meta->'web_don' as don, l.created_at as luc,
           (select s.nhanh_order_id from shipping_orders s join leads o on o.id = s.lead_id
             where o.project_id = l.project_id and s.nhanh_order_id is not null and s.is_mock = false
               and s.status not in ('huy', 'tra_hang') and s.created_at >= l.created_at
               and right(regexp_replace(coalesce(o.phone, ''), '[^0-9]', '', 'g'), 9) = right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9)
             order by s.created_at limit 1) as da_len
    from leads l
    where (l.id = ${leadId} or l.gop_vao = ${leadId})
      and l.source_meta->>'tu_web' = 'true'
      and coalesce(l.source_meta->>'web_loai', 'quick') <> 'callback'
      and l.source_meta->'web_huy' is null and l.source_meta->'web_xoa' is null
      and l.created_at >= now() - interval '30 days'
    order by l.created_at`);
  const so = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return r.rows.map((x) => {
    const d = x.don ?? {};
    const sanPham = (Array.isArray(d.sanPham) ? d.sanPham : [])
      .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
      .map((p) => ({ ten: String(p.ten ?? ""), sl: so(p.sl), gia: so(p.gia) }));
    const tamTinh = d.tamTinh != null ? so(d.tamTinh) : sanPham.reduce((t, p) => t + p.gia * p.sl, 0);
    return {
      leadId: Number(x.id),
      ma: x.ma ?? "",
      tienHang: x.don ? Math.max(0, tamTinh - so(d.giam)) : null,
      sanPham,
      luc: new Date(x.luc).toISOString(),
      donDaLen: x.da_len,
    };
  });
}
