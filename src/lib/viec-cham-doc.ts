// Đọc việc chăm đang chờ, dùng chung cho /resale (QL nhìn cả job) và /my (người chăm).
import { sql, SQL } from "drizzle-orm";
import { db } from "@/db";
import { MocCham, NHAN_MOC } from "@/lib/viec-cham";

export type ViecChamDoc = {
  id: number;
  leadId: number;
  moc: number;
  nhan: string;
  dueAt: string;
  /** Số ngày đã trễ so với hạn (0 = đúng hạn hôm nay). */
  treNgay: number;
  name: string | null;
  phone: string | null;
  value: number | null;
  deliveredAt: string | null;
  nguoiCham: string | null;
};

export async function docViecCham(opts: {
  projectIds: number[];
  /** Có thì chỉ lấy khách của người này + khách CHƯA ai chăm (để cả đội nhận). */
  chiCuaUserId?: number;
  limit?: number;
  bayGio?: Date;
}): Promise<ViecChamDoc[]> {
  if (opts.projectIds.length === 0) return [];
  const gioiHan = opts.limit ?? 30;
  const loc: SQL =
    opts.chiCuaUserId != null
      ? sql`and (l.resale_user_id is null or l.resale_user_id = ${opts.chiCuaUserId})`
      : sql``;

  const r = await db.execute<{
    id: number;
    lead_id: number;
    moc: number;
    due_at: string;
    name: string | null;
    phone: string | null;
    value: string | number | null;
    delivered_at: string | null;
    nguoi_cham: string | null;
  }>(sql`
    select t.id, t.lead_id, t.moc, t.due_at,
           l.name, l.phone,
           coalesce(l.real_value, l.value) as value,
           l.delivered_at,
           u.display_name as nguoi_cham
    from care_tasks t
    join leads l on l.id = t.lead_id
    left join users u on u.id = l.resale_user_id
    where t.status = 'cho'
      and t.project_id in (${sql.join(
        opts.projectIds.map((i) => sql`${i}`),
        sql`, `,
      )})
      and coalesce(l.wholesale, false) = false
      ${loc}
    order by t.due_at asc
    limit ${gioiHan}
  `);

  const nowMs = (opts.bayGio ?? new Date()).getTime();
  return r.rows.map((x) => {
    const due = new Date(x.due_at);
    return {
      id: Number(x.id),
      leadId: Number(x.lead_id),
      moc: Number(x.moc),
      nhan: NHAN_MOC[Number(x.moc) as MocCham] ?? "",
      dueAt: due.toISOString(),
      treNgay: Math.max(0, Math.floor((nowMs - due.getTime()) / 86_400_000)),
      name: x.name,
      phone: x.phone,
      value: x.value == null ? null : Number(x.value),
      deliveredAt: x.delivered_at ? new Date(x.delivered_at).toISOString() : null,
      nguoiCham: x.nguoi_cham,
    };
  });
}
