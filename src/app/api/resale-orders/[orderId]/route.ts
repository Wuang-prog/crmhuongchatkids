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

/**
 * Quyền sửa/xóa đơn tái mua:
 * - CHƯA bắn CAPI: admin, ql (member project), resale (chủ đơn) đều sửa/xóa được.
 * - ĐÃ bắn CAPI (khóa): CHỈ admin — và ghi admin_audit (Meta giữ giá cũ, có dấu vết).
 */
async function canModify(
  user: User,
  order: ResaleOrder,
): Promise<{ ok: true } | { ok: false; error: string; code: number }> {
  if (order.capiSent) {
    return user.role === "admin"
      ? { ok: true }
      : { ok: false, error: "locked_after_capi", code: 403 };
  }
  if (user.role === "admin") return { ok: true };
  if (user.role === "resale") {
    return order.resaleUserId === user.id
      ? { ok: true }
      : { ok: false, error: "not_your_order", code: 403 };
  }
  // ql: phải là member project của đơn
  const memberIds = await getMemberProjectIds(user.id);
  return memberIds.includes(order.projectId)
    ? { ok: true }
    : { ok: false, error: "not_member_of_project", code: 403 };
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

async function loadOrder(req: NextRequest, orderIdRaw: string) {
  const orderId = Number(orderIdRaw);
  if (!Number.isInteger(orderId)) return { error: jsonError(400, "invalid_order_id") };
  const order = await db.query.resaleOrders.findFirst({
    where: eq(resaleOrders.id, orderId),
  });
  if (!order) return { error: jsonError(404, "order_not_found") };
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
    const { order, error: le } = await loadOrder(req, raw);
    if (le) return le;

    const perm = await canModify(user, order);
    if (!perm.ok) return jsonError(perm.code, perm.error);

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

    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(resaleOrders)
        .set({ value, note, updatedAt: now })
        .where(eq(resaleOrders.id, order.id));
      // Sửa SAU khi bắn CAPI (chỉ admin tới được đây): Meta giữ giá cũ → ghi vết.
      if (order.capiSent) {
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
    });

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
    const { user, error } = await requireApiUser("admin", "ql", "resale");
    if (error) return error;
    const { orderId: raw } = await params;
    const { order, error: le } = await loadOrder(req, raw);
    if (le) return le;

    const perm = await canModify(user, order);
    if (!perm.ok) return jsonError(perm.code, perm.error);

    const now = new Date();
    await db.transaction(async (tx) => {
      if (order.capiSent) {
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
        content: `Xóa đơn tái mua ${order.value.toLocaleString("vi-VN")}₫${order.capiSent ? ` (đã bắn CAPI ${order.capiEventId} — Meta vẫn giữ event)` : ""}`,
      });
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("resale-order delete error:", e);
    return jsonError(500, "internal_error");
  }
}
