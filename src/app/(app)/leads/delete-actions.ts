"use server";

import { revalidatePath } from "next/cache";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  adminAudit,
  leadActivities,
  leads,
  resaleOrders,
  shippingOrders,
} from "@/db/schema";
import { requireUser } from "@/lib/auth";

type Blocked = { id: number; name: string; reason: string };
type Res =
  | { ok: true; deleted: number; blocked: Blocked[] }
  | { ok: false; error: string; blocked?: Blocked[] };

/**
 * Xóa CỨNG lead — CHỈ admin. CHẶN xóa lead có DẤU VẾT TIỀN (đã chốt/lên đơn, có đơn
 * giao/COD, có đơn tái mua, hoặc đã gửi Purchase CAPI) để KHÔNG mất bản ghi COD/doanh
 * thu/nhật ký + không lệch báo cáo. Chỉ xóa lead "sạch"; ghi admin_audit snapshot ĐỦ
 * (gồm số tiền). Trả số đã xóa + danh sách bị chặn (kèm lý do) cho UI hiển thị.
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
      // đơn giao (giữ nguyên cột để snapshot số COD vào audit nếu cần)
      shippingOrders: { columns: { id: true, codAmount: true, nhanhOrderId: true } },
      resaleOrders: { columns: { id: true, value: true } },
      activities: { columns: { id: true } },
    },
  });
  if (!rows.length) {
    return { ok: false, error: "Lead không tồn tại (có thể đã bị xóa)." };
  }

  // Phân loại: lead "sạch" (xóa được) vs lead có dấu vết tiền (CHẶN, giữ nguyên).
  const blocked: Blocked[] = [];
  const deletable = rows.filter((l) => {
    const reasons: string[] = [];
    if (l.status === "chot" || l.status === "len_don")
      reasons.push("đã chốt/lên đơn");
    if (l.shippingOrders.length > 0)
      reasons.push(`${l.shippingOrders.length} đơn giao (COD)`);
    if (l.resaleOrders.length > 0)
      reasons.push(`${l.resaleOrders.length} đơn tái mua`);
    if (l.capiPurchaseSent) reasons.push("đã gửi Meta");
    if (reasons.length > 0) {
      blocked.push({ id: l.id, name: l.name, reason: reasons.join(", ") });
      return false;
    }
    return true;
  });

  if (deletable.length === 0) {
    return {
      ok: false,
      error:
        "Không xóa được: mọi lead đã chọn có dữ liệu tiền (đã chốt / đơn giao / tái mua / đã gửi Meta) — giữ lại để bảo toàn số liệu. Nếu là lead sai, đổi trạng thái về “Bỏ” và gỡ đơn trước.",
      blocked,
    };
  }

  await db.transaction(async (tx) => {
    for (const l of deletable) {
      // Lead sạch: KHÔNG có shipping_orders/resale_orders (đã chặn ở trên) → không đụng
      // bản ghi tiền. Chỉ xóa nhật ký + lead. Audit snapshot ĐỦ (gồm số tiền value/real).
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
          activityCount: l.activities.length,
        },
      });
    }
  });

  revalidatePath("/leads");
  return { ok: true, deleted: deletable.length, blocked };
}
