// Sinh việc chăm sau giao hàng. Logic mốc nằm ở lib/viec-cham.ts (thuần, có test).
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { careTasks } from "@/db/schema";
import { MOC_CHAM, mocCanSinhTheoLienHe } from "@/lib/viec-cham";

export type KetQuaSinh = {
  quet: number;
  taoMoi: number;
  theoMoc: Record<number, number>;
};

/**
 * Quét khách đã giao và tạo việc chăm cho các mốc vừa tới hạn.
 *
 * An toàn khi chạy lại: dựa vào ràng buộc duy nhất (lead, mốc) + onConflictDoNothing,
 * nên cron chạy 10 lần cũng chỉ ra một việc mỗi mốc.
 */
export async function sinhViecCham(bayGio = new Date()): Promise<KetQuaSinh> {
  // THEO TỪNG ĐƠN (28/09/2026): D3 tính từ ngày giao thành công của ĐƠN (shipping_orders.shipped_at).
  // 19/10/2026 — mốc SAU tính từ lần LIÊN HỆ GẦN NHẤT của nhân viên (mocCanSinhTheoLienHe, có test):
  // nhật ký gọi / ghi chú / chăm sóc có người làm + tin nhắn gửi khách trong hộp thư, sau ngày giao.
  // Quét 200 ngày (chuỗi mốc có thể giãn quá 60 ngày khi liên hệ trễ); ân hạn chặn đơn quá cũ.
  const som = new Date(bayGio.getTime() - 200 * 86_400_000);
  const ds = await db.execute<{
    don_id: number;
    lead_id: number;
    project_id: number;
    giao_luc: string;
    da_co: Record<string, string> | null;
    lien_he: string | null;
  }>(sql`
    select s.id as don_id, s.lead_id, s.project_id, s.shipped_at as giao_luc,
           (select json_object_agg(t.moc, t.due_at) from care_tasks t where t.shipping_order_id = s.id) as da_co,
           greatest(
             (select max(a.created_at) from lead_activities a
               where a.lead_id = s.lead_id and a.user_id is not null
                 and a.type in ('goi', 'note', 'cham_soc') and a.created_at > s.shipped_at),
             (select max(m.gui_luc) from conversations c join conversation_messages m on m.conversation_id = c.id
               where c.lead_id = s.lead_id and m.tu_khach = false and m.gui_luc > s.shipped_at)
           ) as lien_he
    from shipping_orders s join leads l on l.id = s.lead_id
    where s.status = 'da_giao' and s.is_mock = false and s.shipped_at is not null and s.shipped_at >= ${som}
      -- Lead đã bỏ thì thôi, đừng gọi nữa · khách sỉ sếp giữ riêng — không vào lịch chăm telesale
      and l.status <> 'bo' and l.wholesale = false`);

  const rows: {
    leadId: number;
    projectId: number;
    shippingOrderId: number;
    moc: number;
    dueAt: Date;
  }[] = [];
  const theoMoc: Record<number, number> = {};

  for (const d of ds.rows) {
    const daCo = new Map(Object.entries(d.da_co ?? {}).map(([m, h]) => [Number(m), new Date(h)]));
    if (MOC_CHAM.every((m) => daCo.has(m))) continue;
    const viec = mocCanSinhTheoLienHe(new Date(d.giao_luc), bayGio, {
      daCo,
      lienHeCuoi: d.lien_he ? new Date(d.lien_he) : null,
    });
    for (const v of viec) {
      rows.push({ leadId: Number(d.lead_id), projectId: Number(d.project_id), shippingOrderId: Number(d.don_id), moc: v.moc, dueAt: v.han });
      theoMoc[v.moc] = (theoMoc[v.moc] ?? 0) + 1;
    }
  }

  let taoMoi = 0;
  // Chèn theo lô. Trùng (đơn, mốc) → bỏ qua (chỉ mục duy nhất care_tasks_don_moc_uniq).
  for (let i = 0; i < rows.length; i += 500) {
    const lo = rows.slice(i, i + 500);
    const kq = await db
      .insert(careTasks)
      .values(lo)
      .onConflictDoNothing()
      .returning({ id: careTasks.id });
    taoMoi += kq.length;
  }

  return { quet: ds.rows.length, taoMoi, theoMoc };
}

/** Đếm việc đang chờ, để cron trả về cho người trực nhìn thấy ngay. */
export async function demViecCho(): Promise<{ tong: number; quaHan: number }> {
  const r = await db.execute<{ tong: string; qua_han: string }>(sql`
    select count(*) as tong,
           count(*) filter (where due_at < now() - interval '2 days') as qua_han
    from care_tasks where status = 'cho'
  `);
  const row = r.rows[0];
  return { tong: Number(row?.tong ?? 0), quaHan: Number(row?.qua_han ?? 0) };
}
