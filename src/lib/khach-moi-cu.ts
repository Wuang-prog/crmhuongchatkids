import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { donTinhDoanhThuSql, tienHangDonSql } from "@/lib/tien-hang-don";
import type { KhachMoiCuKy } from "@/lib/khach-moi-cu-thuan";

/**
 * Doanh thu khách mới / khách quay lại + tần suất tái mua trong kỳ (Báo cáo tổng thể,
 * 03/12/2026). Định nghĩa: lib/khach-moi-cu-thuan.ts. Một truy vấn — mỗi khách một dòng.
 */
export async function khachMoiCuKy(
  projectId: number,
  ky: { from: Date; to: Date },
  user: Pick<User, "role">,
): Promise<KhachMoiCuKy> {
  const r = await db.execute<Record<string, string | number | null>>(sql`
    with don as (
      select nullif(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), '') as sdt,
             s.created_at, (${tienHangDonSql("s")})::bigint as tien
      from shipping_orders s left join leads l on l.id = s.lead_id
      where ${donTinhDoanhThuSql("s", projectId, ky.from, ky.to, user)}
    ),
    truoc as (
      select nullif(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), '') as sdt,
             count(*)::int as so_don, max(s.created_at) as cuoi
      from shipping_orders s join leads l on l.id = s.lead_id
      where s.project_id = ${projectId} and s.nhanh_order_id is not null and s.is_mock = false
        and s.status::text not in ('huy', 'tra_hang') and s.created_at < ${ky.from}
      group by 1
    ),
    khach as (
      select d.sdt, count(*)::int as so_don, sum(d.tien)::bigint as tien, min(d.created_at) as dau,
             max(t.so_don) as so_don_truoc, max(t.cuoi) as cuoi
      from don d left join truoc t on t.sdt = d.sdt
      where d.sdt is not null
      group by d.sdt
    )
    select
      count(*) filter (where so_don_truoc is null)::int as moi_khach,
      coalesce(sum(so_don) filter (where so_don_truoc is null), 0)::int as moi_don,
      coalesce(sum(tien) filter (where so_don_truoc is null), 0)::bigint as moi_tien,
      count(*) filter (where so_don_truoc is null and so_don >= 2)::int as moi_mua_lai,
      count(*) filter (where so_don_truoc is not null)::int as cu_khach,
      coalesce(sum(so_don) filter (where so_don_truoc is not null), 0)::int as cu_don,
      coalesce(sum(tien) filter (where so_don_truoc is not null), 0)::bigint as cu_tien,
      percentile_cont(0.5) within group (order by extract(epoch from dau - cuoi) / 86400)
        filter (where cuoi is not null) as chu_ky_tv,
      avg(extract(epoch from dau - cuoi) / 86400) filter (where cuoi is not null) as chu_ky_tb,
      count(*) filter (where so_don_truoc + so_don = 2)::int as lan2,
      count(*) filter (where so_don_truoc + so_don = 3)::int as lan3,
      count(*) filter (where so_don_truoc + so_don between 4 and 5)::int as lan4_5,
      count(*) filter (where so_don_truoc + so_don >= 6)::int as lan6,
      (select count(*) from don where sdt is null)::int as kr_don,
      (select coalesce(sum(tien), 0) from don where sdt is null)::bigint as kr_tien
    from khach`);
  const x = r.rows[0] ?? {};
  const n = (k: string) => Number(x[k] ?? 0);
  const ngay = (k: string) => (x[k] == null ? null : Math.round(Number(x[k])));
  return {
    moi: { soKhach: n("moi_khach"), soDon: n("moi_don"), doanhThu: n("moi_tien") },
    cu: { soKhach: n("cu_khach"), soDon: n("cu_don"), doanhThu: n("cu_tien") },
    khongRo: { soKhach: 0, soDon: n("kr_don"), doanhThu: n("kr_tien") },
    moiMuaLaiTrongKy: n("moi_mua_lai"),
    chuKyTrungVi: ngay("chu_ky_tv"),
    chuKyTrungBinh: ngay("chu_ky_tb"),
    phanBoLanMua: { lan2: n("lan2"), lan3: n("lan3"), lan4_5: n("lan4_5"), lan6: n("lan6") },
  };
}
