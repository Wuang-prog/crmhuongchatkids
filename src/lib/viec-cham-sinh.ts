// Sinh việc chăm sau giao hàng. Logic mốc nằm ở lib/viec-cham.ts (thuần, có test).
import { and, eq, gte, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { careTasks, leads, shippingOrders } from "@/db/schema";
import {
  MocCham,
  hanMoc,
  mocCanSinh,
  ngayGiaoSomNhatCanQuet,
} from "@/lib/viec-cham";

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
  const som = ngayGiaoSomNhatCanQuet(bayGio);

  // THEO TỪNG ĐƠN (28/09/2026): ngày bắt đầu = ngày giao thành công của ĐƠN
  // (shipping_orders.shipped_at). Khách mua lại có lịch riêng cho đơn mới — trước đây
  // lịch gắn với khách (leads.delivered_at = lần giao ĐẦU) nên đơn thứ hai không ai chăm.
  const ds = await db
    .select({
      donId: shippingOrders.id,
      leadId: shippingOrders.leadId,
      projectId: shippingOrders.projectId,
      giaoLuc: shippingOrders.shippedAt,
    })
    .from(shippingOrders)
    .innerJoin(leads, eq(leads.id, shippingOrders.leadId))
    .where(
      and(
        eq(shippingOrders.status, "da_giao"),
        eq(shippingOrders.isMock, false),
        isNotNull(shippingOrders.shippedAt),
        gte(shippingOrders.shippedAt, som),
        // Lead đã bỏ thì thôi, đừng gọi nữa
        ne(leads.status, "bo"),
        // Khách sỉ sếp giữ riêng — không đưa vào lịch chăm của telesale
        eq(leads.wholesale, false),
      ),
    );

  const rows: {
    leadId: number;
    projectId: number;
    shippingOrderId: number;
    moc: number;
    dueAt: Date;
  }[] = [];
  const theoMoc: Record<number, number> = {};

  for (const d of ds) {
    if (!d.giaoLuc) continue;
    for (const m of mocCanSinh(d.giaoLuc, bayGio)) {
      rows.push({
        leadId: d.leadId,
        projectId: d.projectId,
        shippingOrderId: d.donId,
        moc: m,
        dueAt: hanMoc(d.giaoLuc, m as MocCham),
      });
      theoMoc[m] = (theoMoc[m] ?? 0) + 1;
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

  return { quet: ds.length, taoMoi, theoMoc };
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
