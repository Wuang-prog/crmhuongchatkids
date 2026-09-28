import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  adminAudit,
  leadActivities,
  resaleOrders,
  type ResaleOrder,
} from "@/db/schema";
import {
  getMemberProjectIds,
  jsonError,
  parseOptionalInt,
  requireApiUser,
} from "@/lib/api";
import type { User } from "@/db/schema";
import { xemToanBoDon } from "@/lib/pham-vi-don";

type Denied = { error: string; code: number };

/**
 * Quyền sửa/xóa đơn tái mua (đánh giá với capiSent ĐỌC DƯỚI ROW-LOCK trong transaction
 * để không lọt cửa sổ CAPI bắn bất đồng bộ):
 * - CHƯA bắn CAPI: admin, ql (member project), resale (chủ đơn).
 * - ĐÃ bắn CAPI (khóa): CHỈ admin — và ghi admin_audit (Meta giữ giá cũ, có dấu vết).
 */
function permCheck(
  user: User,
  order: ResaleOrder,
  capiSent: boolean,
  memberIds: number[],
): Denied | null {
  if (capiSent) {
    return user.role === "admin"
      ? null
      : { error: "locked_after_capi", code: 403 };
  }
  if (user.role === "admin") return null;
  // Bị gỡ khỏi project = mất quyền thao tác đơn của project đó — áp cho CẢ ql LẪN
  // resale. Trước đây nhánh resale chỉ so resale_user_id nên người đã bị gỡ khỏi job
  // vẫn sửa/xóa được đơn tái mua cũ của mình, lệch với mọi route khác trong hệ.
  if (!memberIds.includes(order.projectId)) {
    return { error: "not_member_of_project", code: 403 };
  }
  // 28/09/2026 — PHẠM VI ĐƠN: không phải admin thì CHỈ đơn ghi nhận cho chính mình
  // (resale_user_id), kể cả QL. Trước đây QL sửa/xoá được đơn tái mua của mọi người trong
  // job chỉ bằng cách đổi orderId trên URL.
  return order.resaleUserId === user.id || xemToanBoDon(user)
    ? null
    : { error: "not_your_order", code: 403 };
}

function auditSnapshot(o: ResaleOrder) {
  return {
    leadId: o.leadId,
    projectId: o.projectId,
    resaleUserId: o.resaleUserId,
    value: o.value,
    note: o.note,
    capiSent: o.capiSent,
    capiEventId: o.capiEventId,
  };
}

async function loadOrder(orderIdRaw: string) {
  const orderId = Number(orderIdRaw);
  if (!Number.isInteger(orderId))
    return { error: jsonError(400, "invalid_order_id") as NextResponse };
  const order = await db.query.resaleOrders.findFirst({
    where: eq(resaleOrders.id, orderId),
  });
  if (!order)
    return { error: jsonError(404, "order_not_found") as NextResponse };
  return { order };
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ orderId: string }> },
) {
  try {
    const { user, error } = await requireApiUser("admin", "ql", "resale");
    if (error) return error;
    const { orderId: raw } = await params;
    const { order, error: le } = await loadOrder(raw);
    if (le) return le;

    const body = await req.json().catch(() => null);
    let value = order.value;
    if (body?.value !== undefined) {
      const v = parseOptionalInt(body.value);
      if (v === "invalid" || v === null) return jsonError(400, "invalid_value");
      if (v <= 0) return jsonError(400, "invalid_value");
      value = v;
    }
    let note = order.note;
    if (body?.note !== undefined) {
      note =
        typeof body.note === "string" && body.note.trim()
          ? body.note.trim()
          : null;
    }
    let product = order.product;
    if (body?.product !== undefined) {
      product =
        typeof body.product === "string" && body.product.trim()
          ? body.product.trim()
          : null;
    }

    // Cần cho CẢ ql lẫn resale (admin bỏ qua vì toàn quyền).
    const memberIds =
      user.role === "admin" ? [] : await getMemberProjectIds(user.id);

    const now = new Date();
    const result = await db.transaction(async (tx): Promise<Denied | null> => {
      // Khóa hàng + đọc capiSent MỚI NHẤT (chống race với fireResalePurchase trong after())
      const [locked] = await tx
        .select({ capiSent: resaleOrders.capiSent })
        .from(resaleOrders)
        .where(eq(resaleOrders.id, order.id))
        .for("update");
      if (!locked) return { error: "order_not_found", code: 404 };
      const capiSent = locked.capiSent;

      const denied = permCheck(user, order, capiSent, memberIds);
      if (denied) return denied;

      await tx
        .update(resaleOrders)
        .set({ value, product, note, updatedAt: now })
        .where(eq(resaleOrders.id, order.id));
      // Sửa SAU khi bắn CAPI (chỉ admin tới được đây): Meta giữ giá cũ → ghi vết.
      if (capiSent) {
        await tx.insert(adminAudit).values({
          actorUserId: user.id,
          action: "edit_resale_order_after_capi",
          targetType: "resale_order",
          targetId: order.id,
          detail: { before: auditSnapshot(order), after: { value, note } },
        });
        await tx.insert(leadActivities).values({
          leadId: order.leadId,
          userId: user.id,
          type: "note",
          content: `CẢNH BÁO: admin sửa đơn tái mua ${order.value.toLocaleString("vi-VN")}→${value.toLocaleString("vi-VN")}₫ SAU khi đã bắn CAPI (${order.capiEventId}). Meta giữ giá cũ.`,
        });
      }
      return null;
    });
    if (result) return jsonError(result.code, result.error);

    return NextResponse.json({ ok: true, orderId: order.id });
  } catch (e) {
    console.error("resale-order patch error:", e);
    return jsonError(500, "internal_error");
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ orderId: string }> },
) {
  try {
    // XOÁ: chỉ QL/admin (chị Mai 15/09/2026: "sale/CSKH chỉ tạo mới và sửa đơn mới, KHÔNG
    // có quyền xoá đơn"). CSKH ghi nhầm thì sửa lại hoặc nhờ QL xoá.
    const { user, error } = await requireApiUser("admin", "ql");
    if (error) return error;
    const { orderId: raw } = await params;
    const { order, error: le } = await loadOrder(raw);
    if (le) return le;

    const memberIds =
      user.role === "admin" ? [] : await getMemberProjectIds(user.id);

    const result = await db.transaction(async (tx): Promise<Denied | null> => {
      const [locked] = await tx
        .select({ capiSent: resaleOrders.capiSent })
        .from(resaleOrders)
        .where(eq(resaleOrders.id, order.id))
        .for("update");
      if (!locked) return { error: "order_not_found", code: 404 };
      const capiSent = locked.capiSent;

      const denied = permCheck(user, order, capiSent, memberIds);
      if (denied) return denied;

      if (capiSent) {
        await tx.insert(adminAudit).values({
          actorUserId: user.id,
          action: "delete_resale_order_after_capi",
          targetType: "resale_order",
          targetId: order.id,
          detail: auditSnapshot(order),
        });
      }
      await tx.delete(resaleOrders).where(eq(resaleOrders.id, order.id));
      await tx.insert(leadActivities).values({
        leadId: order.leadId,
        userId: user.id,
        type: "note",
        content: `Xóa đơn tái mua ${order.value.toLocaleString("vi-VN")}₫${capiSent ? ` (đã bắn CAPI ${order.capiEventId} — Meta vẫn giữ event)` : ""}`,
      });
      return null;
    });
    if (result) return jsonError(result.code, result.error);

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("resale-order delete error:", e);
    return jsonError(500, "internal_error");
  }
}
