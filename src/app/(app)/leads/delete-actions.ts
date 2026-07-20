"use server";

import { revalidatePath } from "next/cache";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit, leadActivities, leads, shippingOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";

type Res = { ok: true; deleted: number } | { ok: false; error: string };

/**
 * Xóa CỨNG lead — CHỈ admin. Xóa lead + activities + shipping_orders trong 1
 * transaction (FK không cascade nên phải xóa con trước), ghi 1 dòng admin_audit
 * snapshot mỗi lead (không hồi phục được). Trả số lead đã xóa.
 */
export async function deleteLeads(input: {
  leadIds: number[];
}): Promise<Res> {
  const user = await requireUser();
  if (user.role !== "admin") {
    return { ok: false, error: "Chỉ admin được xóa lead." };
  }

  const ids = [...new Set(input.leadIds)].filter(
    (n) => Number.isInteger(n) && n > 0,
  );
  if (!ids.length) return { ok: false, error: "Không có lead hợp lệ." };

  const rows = await db.query.leads.findMany({
    where: inArray(leads.id, ids),
    with: {
      shippingOrders: { columns: { id: true } },
      activities: { columns: { id: true } },
    },
  });
  if (!rows.length) {
    return { ok: false, error: "Lead không tồn tại (có thể đã bị xóa)." };
  }

  await db.transaction(async (tx) => {
    for (const l of rows) {
      await tx.delete(shippingOrders).where(eq(shippingOrders.leadId, l.id));
      await tx.delete(leadActivities).where(eq(leadActivities.leadId, l.id));
      await tx.delete(leads).where(eq(leads.id, l.id));
      await tx.insert(adminAudit).values({
        actorUserId: user.id,
        action: "delete_lead",
        targetType: "lead",
        targetId: l.id,
        detail: {
          name: l.name,
          phone: l.phone,
          status: l.status,
          projectId: l.projectId,
          realValue: l.realValue,
          value: l.value,
          capiPurchaseSent: l.capiPurchaseSent,
          shippingCount: l.shippingOrders.length,
          activityCount: l.activities.length,
        },
      });
    }
  });

  revalidatePath("/leads");
  return { ok: true, deleted: rows.length };
}
