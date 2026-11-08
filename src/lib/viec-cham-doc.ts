// Đọc việc chăm đang chờ, dùng chung cho /resale (QL nhìn cả job) và /my (người chăm).
import { sql, SQL } from "drizzle-orm";
import { db } from "@/db";
import { MOC_CHAM, MocCham, NHAN_MOC } from "@/lib/viec-cham";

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
  /** Có thì chỉ lấy khách người này phụ trách (28/09/2026). */
  chiCuaUserId?: number;
  limit?: number;
  bayGio?: Date;
  /** Người xem (28/09/2026, lib/pham-vi-don.ts): "Đơn đầu" là tiền chốt của người GỌI —
   *  không phải admin thì chỉ thấy khi chính mình chốt khách đó. */
  nguoiXem: { id: number; role: string };
}): Promise<ViecChamDoc[]> {
  if (opts.projectIds.length === 0) return [];
  const gioiHan = opts.limit ?? 30;
  const loc: SQL =
    opts.chiCuaUserId != null
      ? // 28/09/2026: chỉ khách MÌNH phụ trách — khách chưa ai phụ trách nằm ở "Chờ phân
        // công" của QL (tab Việc cần làm hôm nay), nhân viên không tự nhận.
        sql`and l.resale_user_id = ${opts.chiCuaUserId}`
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
           case when ${opts.nguoiXem.role === "admin" || opts.nguoiXem.role === "ql"} or l.assigned_to = ${opts.nguoiXem.id}
                     or l.resale_user_id = ${opts.nguoiXem.id}
                then coalesce(l.real_value, l.value) end as value,
           l.delivered_at,
           u.display_name as nguoi_cham
    from care_tasks t
    join leads l on l.id = t.lead_id
    left join users u on u.id = l.resale_user_id
    where t.status in ('cho', 'da_lien_he')
      and t.moc in (${sql.join(MOC_CHAM.map((m) => sql`${m}`), sql`, `)})
      and t.project_id in (${sql.join(
        opts.projectIds.map((i) => sql`${i}`),
        sql`, `,
      )})
      and coalesce(l.wholesale, false) = false
      and l.an_luc is null and l.gop_vao is null and l.kho_loai_luc is null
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
