import { NextRequest, NextResponse } from "next/server";
import { formatDate, formatDateTime } from "@/lib/format";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads } from "@/db/schema";
import {
  getMemberProjectIds,
  jsonError,
  parseDateField,
  requireApiUser,
} from "@/lib/api";
import { blockedWholesale } from "@/lib/wholesale";
import { laDoiBan } from "@/lib/vai-tro";

/**
 * Resale cập nhật chăm sóc sau bán. Body: { deliveredAt?, resaleNote?, resaleNextAt? }
 * - resale: chỉ lead có resale_user_id là mình
 * - ql: lead thuộc project mình là member; admin: mọi lead
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    // 04/12/2026: + CSKH page / Sale page — khách được giao chăm (resale_user_id) cho họ.
    const { user, error } = await requireApiUser("admin", "ql", "sale", "resale", "cskh", "sale_page");
    if (error) return error;

    const { id } = await params;
    const leadId = Number(id);
    if (!Number.isInteger(leadId)) return jsonError(400, "invalid_lead_id");

    const lead = await db.query.leads.findFirst({
      where: eq(leads.id, leadId),
    });
    if (!lead) return jsonError(404, "lead_not_found");
    // KHÁCH SỈ: sếp giữ riêng — chặn cả khi lead đang gán cho chính người gọi API.
    if (blockedWholesale(user, lead)) return jsonError(403, "forbidden");

    // resale/sale chỉ chăm được lead resale_user_id là mình (resale = chủ lực chăm sóc)
    if (
      laDoiBan(user.role) &&
      lead.resaleUserId !== user.id
    ) {
      return jsonError(403, "not_your_lead");
    }
    // Bị gỡ khỏi project = mất quyền thao tác lead project đó ngay
    if (user.role !== "admin") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(lead.projectId)) {
        return jsonError(403, "not_member_of_project");
      }
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object")
      return jsonError(400, "invalid_json");

    const deliveredAt = parseDateField(body.deliveredAt);
    if (deliveredAt === "invalid") return jsonError(400, "invalid_deliveredAt");
    const resaleNextAt = parseDateField(body.resaleNextAt);
    if (resaleNextAt === "invalid")
      return jsonError(400, "invalid_resaleNextAt");
    const resaleNote: unknown = body.resaleNote;
    if (resaleNote !== undefined && typeof resaleNote !== "string") {
      return jsonError(400, "invalid_resaleNote");
    }

    if (
      deliveredAt === undefined &&
      resaleNextAt === undefined &&
      resaleNote === undefined
    ) {
      return jsonError(400, "nothing_to_update");
    }

    const now = new Date();
    // Nhật ký là để NGƯỜI đọc: trước ghi "note: …" + ISO UTC "2026-09-28T03:00:00.000Z",
    // CSKH nhìn nhật ký khách thấy chữ lạ + giờ lệch 7 tiếng (soi tận mắt 14/09/2026).
    // Bản cũ trong DB được dịch lúc hiện ở timeline.tsx (dichNoiDungNhatKy).
    const changes: string[] = [];
    if (deliveredAt !== undefined)
      changes.push(`Ngày giao: ${deliveredAt ? formatDate(deliveredAt) : "xoá"}`);
    if (resaleNextAt !== undefined)
      changes.push(`Hẹn chăm sóc: ${resaleNextAt ? formatDateTime(resaleNextAt) : "xoá"}`);
    if (resaleNote !== undefined) changes.push(resaleNote.trim() || "(xoá ghi chú)");

    await db.transaction(async (tx) => {
      await tx
        .update(leads)
        .set({
          ...(deliveredAt !== undefined && { deliveredAt }),
          ...(resaleNextAt !== undefined && { resaleNextAt }),
          ...(resaleNote !== undefined && { resaleNote }),
          updatedAt: now,
        })
        .where(eq(leads.id, lead.id));

      await tx.insert(leadActivities).values({
        leadId: lead.id,
        userId: user.id,
        type: "cham_soc",
        content: changes.join(" · "),
      });
    });

    return NextResponse.json({ ok: true, leadId: lead.id });
  } catch (e) {
    console.error("resale error:", e);
    return jsonError(500, "internal_error");
  }
}
