import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { canSeeWholesale } from "@/lib/wholesale";

// ════════════════════════════════════════════════════════════════════════════
// SỐ VẬN HÀNH "NGAY LÚC NÀY" trên Dashboard (04/11/2026 — chủ chọn thêm 2 thẻ). Không theo bộ lọc kỳ: đơn tháng
// trước còn đang giao vẫn là tiền sắp về, đơn mới hôm qua chưa làm vẫn là việc phải làm.
//   · Tiền đang trên đường = COD đơn Nhanh đang chuyển + tiền thực nhận đơn Shopee đang giao.
//   · Đơn chờ xử lý = đơn Nhanh chưa đóng gói + đơn website chưa lên Nhanh (cùng luật mục "Chưa xử lý" ở
//     tab Đơn website, lib/don-web.ts) + đơn Shopee chưa giao cho hãng.
// ════════════════════════════════════════════════════════════════════════════

export type TienTrenDuong = { soDon: number; cod: number; soDonSan: number; thucNhanSan: number };
export type DonChoXuLy = { nhanh: number; web: number; san: number };

const anSi = (user: Pick<User, "role">) =>
  canSeeWholesale(user) ? sql`` : sql`and not exists (select 1 from leads wl where wl.id = s.lead_id and wl.wholesale = true)`;

export async function tienDangTrenDuong(projectId: number, user: Pick<User, "role">): Promise<TienTrenDuong> {
  const [a, b] = await Promise.all([
    db.execute<{ n: number; cod: string | null }>(sql`
      select count(*)::int as n, sum(s.cod_amount) as cod
      from shipping_orders s
      where s.project_id = ${projectId} and s.is_mock = false and s.nhanh_order_id is not null
        and s.status = 'dang_giao' ${anSi(user)}`),
    db.execute<{ n: number; tien: string | null }>(sql`
      select count(*)::int as n, sum(thuc_nhan) as tien from don_san
      where project_id = ${projectId} and trang_thai = 'dang_giao'`),
  ]);
  return {
    soDon: Number(a.rows[0]?.n ?? 0),
    cod: Number(a.rows[0]?.cod ?? 0),
    soDonSan: Number(b.rows[0]?.n ?? 0),
    thucNhanSan: Number(b.rows[0]?.tien ?? 0),
  };
}

export async function donChoXuLy(projectId: number, user: Pick<User, "role">): Promise<DonChoXuLy> {
  const [a, b, c] = await Promise.all([
    // 54 Đơn mới · 55 Đang xác nhận · 56 Đã xác nhận · 57 Chờ khách xác nhận · 42 Đang đóng gói.
    db.execute<{ n: number }>(sql`
      select count(*)::int as n from shipping_orders s
      where s.project_id = ${projectId} and s.is_mock = false and s.nhanh_order_id is not null
        and (s.nhanh_trang_thai in (54, 55, 56, 57, 42) or (s.nhanh_trang_thai is null and s.status = 'cho_xac_nhan'))
        ${anSi(user)}`),
    db.execute<{ n: number }>(sql`
      select count(*)::int as n from leads l
      where l.project_id = ${projectId} and l.source_meta->>'tu_web' = 'true' and l.source_meta->'web_xoa' is null
        and coalesce(l.source_meta->>'web_loai', 'quick') <> 'callback'
        and (select p.status from leads p where p.id = coalesce(l.gop_vao, l.id)) <> 'bo'
        and not exists (
          select 1 from shipping_orders s join leads o on o.id = s.lead_id
          where o.project_id = l.project_id and s.is_mock = false and s.nhanh_order_id is not null and s.status <> 'huy'
            and right(regexp_replace(coalesce(o.phone, ''), '[^0-9]', '', 'g'), 9) = right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9)
            and s.created_at >= l.created_at - interval '1 hour')`),
    db.execute<{ n: number }>(sql`
      select count(*)::int as n from don_san
      where project_id = ${projectId} and trang_thai in ('cho_xac_nhan', 'da_xac_nhan')`),
  ]);
  return { nhanh: Number(a.rows[0]?.n ?? 0), web: Number(b.rows[0]?.n ?? 0), san: Number(c.rows[0]?.n ?? 0) };
}
