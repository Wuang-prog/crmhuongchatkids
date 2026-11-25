import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * ĐƠN TỰ VẬN CHUYỂN CHƯA BẤM "THÀNH CÔNG" (25/11/2026 — chủ: "danh sách đơn tự vận chuyển đóng gói
 * quá N ngày (N = 3) … để kho bấm Thành công trên Nhanh. Thêm cảnh báo mỗi sáng nếu còn đơn tồn").
 *
 * Vì sao: hãng "Tự Vận Chuyển" (carrier.id 12) không báo trạng thái về Nhanh — đơn đứng mãi ở
 * 40 Đã đóng gói / 59 Đang chuyển cho tới khi có người bấm tay "Thành công". CRM chép theo Nhanh
 * nên cũng đứng → tổng chi tiêu / hạng khách trên web = 0 dù khách đã nhận hàng (đơn 886908834).
 * CRM KHÔNG tự đổi trạng thái (chủ dặn) — chỉ nêu tên để kho bấm trên Nhanh; cron 30 phút kéo về.
 *
 * MỐC TÍNH NGÀY: 40 → lúc đóng gói (info.packedAt); 59 → lần cuối Nhanh đổi đơn (info.updatedAt);
 * thiếu thì ngày lên đơn.
 */
export const SO_NGAY_TU_VC = 3;
export const MA_TU_VC_TON = [40, 59] as const;

const epoch = (k: string) =>
  sql.raw(
    `case when s.raw_response->'info'->>'${k}' ~ '^[1-9][0-9]{8,10}$' then to_timestamp((s.raw_response->'info'->>'${k}')::bigint) end`,
  );
/** Mốc đơn bắt đầu "nằm chờ bấm". */
export const MOC_TU_VC_SQL = sql`coalesce(case when s.nhanh_trang_thai = 40 then ${epoch("packedAt")} else ${epoch("updatedAt")} end, s.created_at)`;

const dieuKien = (soNgay: number) => sql`s.is_mock = false and s.nhanh_order_id is not null
  and s.status in ('da_xac_nhan', 'dang_giao')
  and s.nhanh_trang_thai in (40, 59)
  and (s.raw_response->'carrier'->>'id' = '12' or s.raw_response->'carrier'->>'name' ilike 'tự vận chuyển')
  and ${MOC_TU_VC_SQL} < now() - make_interval(days => ${soNgay})`;

export type DonTuVc = {
  id: number;
  ma: string;
  ma_nhanh: number;
  luc: string;
  moc: string;
  so_ngay: number;
  tien: string | null;
  ten: string;
  nv: string | null;
  ban_giao: string | null;
};

/** Danh sách của MỘT job, cũ nhất trước. `anSi`: ẩn đơn khách sỉ (mọi vai trò trừ admin). */
export async function dsDonTuVcTon(projectId: number, soNgay: number, anSi: boolean): Promise<DonTuVc[]> {
  const r = await db.execute<DonTuVc>(sql`
    select s.id, s.nhanh_order_id as ma, s.nhanh_trang_thai as ma_nhanh, s.created_at as luc,
           ${MOC_TU_VC_SQL} as moc,
           floor(extract(epoch from now() - ${MOC_TU_VC_SQL}) / 86400)::int as so_ngay,
           s.cod_amount as tien, s.customer_name as ten,
           coalesce(u.display_name, nullif(s.raw_response->'info'->>'saleName', '')) as nv,
           (select string_agg(x, ', ') from jsonb_array_elements_text(
              case when jsonb_typeof(s.raw_response->'info'->'handoverIds') = 'array' then s.raw_response->'info'->'handoverIds' else '[]'::jsonb end) x) as ban_giao
    from shipping_orders s
    left join leads l on l.id = s.lead_id
    left join users u on u.id = s.created_by
    where s.project_id = ${projectId} and ${dieuKien(soNgay)}
      ${anSi ? sql`and coalesce(l.wholesale, false) = false` : sql``}
    order by ${MOC_TU_VC_SQL} asc
    limit 1000`);
  return r.rows;
}

/** Số đơn tồn theo job — cho cảnh báo buổi sáng (không tiền, không SĐT). */
export async function demDonTuVcTon(soNgay = SO_NGAY_TU_VC): Promise<{ projectId: number; job: string; n: number }[]> {
  const r = await db.execute<{ project_id: number; job: string; n: number }>(sql`
    select s.project_id, p.name as job, count(*)::int as n
    from shipping_orders s join projects p on p.id = s.project_id
    where ${dieuKien(soNgay)}
    group by 1, 2 order by 1`);
  return r.rows.map((x) => ({ projectId: Number(x.project_id), job: x.job, n: Number(x.n) }));
}
