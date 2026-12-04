import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { canSeeWholesale } from "@/lib/wholesale";
import { tienHangDonSql } from "@/lib/tien-hang-don";
import { NGUON_SQL, NGUON_UPSALE } from "@/lib/doanh-thu-nguon";
import { nhomCuaNguon, type NhomNguon } from "@/lib/nhom-nguon-don";
import { chiTietDonNhanh, type DongDonNhanh, type DonLichSu } from "@/lib/lich-su-mua";

// ════════════════════════════════════════════════════════════════════════════
// ĐƠN TẠO RA DOANH THU (04/12/2026 — chủ: "hiện thêm tất cả doanh thu đó ở những đơn nào và chi
// tiết đơn"). CÙNG LUẬT với lib/doanh-thu-nguon.ts (thẻ Tổng doanh số / Doanh số theo nhóm / bảng
// nguồn trên Dashboard): đơn Nhanh LÊN trong kỳ, trừ huỷ/hoàn, khách sỉ ẩn với người không xem sỉ;
// phần Upsale của đơn web tách thành dòng riêng. Tổng trang này phải KHỚP số trên Dashboard.
// Shopee (đơn sàn) có trang riêng /doanh-thu-shopee.
// ════════════════════════════════════════════════════════════════════════════

const NGUON_GOP_KHAC = ["chị duyên"];

export type DongDoanhThu = {
  id: number;
  nguon: string;
  nhom: NhomNguon;
  /** Phần tiền đơn này tính cho nguồn của dòng (đơn web có upsale: tách hai dòng). */
  tien: number;
  luc: string;
};

/** Mọi dòng doanh thu trong kỳ (nhẹ — không kèm chi tiết), mới nhất trước. */
export async function dsDongDoanhThu(
  projectId: number,
  ky: { from: Date; to: Date },
  user: Pick<User, "role">,
): Promise<DongDoanhThu[]> {
  const anSi = canSeeWholesale(user)
    ? sql``
    : sql`and not exists (select 1 from leads wl where wl.id = s.lead_id and wl.wholesale = true)`;
  const r = await db.execute<{ id: number; nguon: string; tien: string; luc: string }>(sql`
    with g as (
      select s.id, ${NGUON_SQL} as nguon, s.created_at, ${tienHangDonSql("s")} as tien, coalesce(s.tien_upsale, 0) as up
      from shipping_orders s
      where s.project_id = ${projectId} and s.nhanh_order_id is not null and s.is_mock = false
        and s.status::text not in ('huy', 'tra_hang')
        and s.created_at >= ${ky.from} and s.created_at <= ${ky.to} ${anSi}
    )
    select id, nguon, created_at as luc, tien - least(up, greatest(tien, 0)) as tien from g
    union all
    select id, ${NGUON_UPSALE}, created_at, least(up, greatest(tien, 0)) from g where up > 0
    order by luc desc, id desc`);
  return r.rows.map((x) => {
    const nguon = NGUON_GOP_KHAC.includes(x.nguon.toLowerCase()) ? "Khác" : x.nguon;
    return { id: Number(x.id), nguon, nhom: nhomCuaNguon(nguon), tien: Number(x.tien) || 0, luc: new Date(x.luc).toISOString() };
  });
}

export type DonDoanhThu = DonLichSu & { khach: string; sdt: string | null; nguon: string; nguoiLen: string | null };

/** Chi tiết các đơn theo id (giữ thứ tự id truyền vào). */
export async function chiTietDonDoanhThu(ids: number[]): Promise<Map<number, DonDoanhThu>> {
  const ra = new Map<number, DonDoanhThu>();
  if (ids.length === 0) return ra;
  const r = await db.execute<DongDonNhanh & { khach: string | null; sdt: string | null; nguon: string }>(sql`
    select s.id, s.lead_id, s.nhanh_order_id as ma, s.created_at as luc, s.shipped_at as gui_luc,
           s.status, s.raw_request, s.raw_response, ${tienHangDonSql("s")} as tien_hang,
           s.cod_amount as cod, s.ship_fee, u.display_name as nguoi_tao,
           s.customer_name as khach, s.customer_mobile as sdt, ${NGUON_SQL} as nguon
    from shipping_orders s
    left join users u on u.id = s.created_by
    where s.id in (${sql.join(
      ids.map((i) => sql`${i}`),
      sql`, `,
    )})`);
  for (const d of r.rows) {
    ra.set(Number(d.id), {
      ...chiTietDonNhanh(d),
      khach: d.khach?.trim() || "Khách",
      sdt: d.sdt,
      nguon: d.nguon,
      nguoiLen: d.nguoi_tao,
    });
  }
  return ra;
}
