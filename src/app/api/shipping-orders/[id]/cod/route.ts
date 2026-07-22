import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, shippingOrders } from "@/db/schema";
import {
  getMemberProjectIds,
  jsonError,
  parseDateField,
  requireApiUser,
} from "@/lib/api";

/**
 * Đối soát COD (bản tạm, chưa có Nhanh): đánh dấu đơn đã/chưa nhận tiền COD.
 * Body: { paid: boolean, paidAt?: ISO }
 * - admin/ql (member project). cod_paid_by = người bấm (nhập tay). Khi Nhanh chạy sẽ
 *   tự set cod_paid (cod_paid_by = null) → cùng cột, không phải làm lại.
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user, error } = await requireApiUser("admin", "ql");
    if (error) return error;

    const { id } = await params;
    const orderId = Number(id);
    if (!Number.isInteger(orderId)) return jsonError(400, "invalid_order_id");

    const order = await db.query.shippingOrders.findFirst({
      where: eq(shippingOrders.id, orderId),
    });
    if (!order) return jsonError(404, "order_not_found");

    if (user.role === "ql") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(order.projectId)) {
        return jsonError(403, "not_member_of_project");
      }
    }

    const body = await req.json().catch(() => null);
    const paid = body?.paid === true;
    const paidAt = parseDateField(body?.paidAt);
    if (paidAt === "invalid") return jsonError(400, "invalid_paidAt");

    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(shippingOrders)
        .set(
          paid
            ? {
                codPaid: true,
                codPaidAt: paidAt ?? now,
                codPaidBy: user.id,
                updatedAt: now,
              }
            : { codPaid: false, codPaidAt: null, codPaidBy: null, updatedAt: now },
        )
        .where(eq(shippingOrders.id, order.id));
      // MỤC 11: thu được tiền COD = khách ĐÃ NHẬN HÀNG → set delivered_at cho lead (nếu
      // chưa có), để lead đủ điều kiện vào hàng chờ resale. coalesce = không đè mốc cũ.
      if (paid) {
        await tx
          .update(leads)
          .set({
            deliveredAt: sql`coalesce(${leads.deliveredAt}, ${paidAt ?? now})`,
            updatedAt: now,
          })
          .where(eq(leads.id, order.leadId));
      }
      await tx.insert(leadActivities).values({
        leadId: order.leadId,
        userId: user.id,
        type: "note",
        content: paid
          ? `Đối soát COD: ĐÃ nhận ${(order.codAmount ?? 0).toLocaleString("vi-VN")}₫ (đơn ${order.nhanhOrderId ?? order.id}) · đánh dấu đã giao`
          : `Đối soát COD: bỏ đánh dấu đã nhận (đơn ${order.nhanhOrderId ?? order.id})`,
      });
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("cod reconcile error:", e);
    return jsonError(500, "internal_error");
  }
}
