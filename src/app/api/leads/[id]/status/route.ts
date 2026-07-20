import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, leadStatus } from "@/db/schema";
import {
  getMemberProjectIds,
  jsonError,
  parseDateField,
  requireApiUser,
} from "@/lib/api";

const SETTABLE = leadStatus.enumValues.filter((s) => s !== "cho_chia");

/**
 * Đổi trạng thái lead. Body: { status, henLaiAt?, realValue?, note? }
 * - telesale: chỉ lead assigned_to mình
 * - ql: lead thuộc project mình là member; admin: mọi lead
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, error } = await requireApiUser("admin", "ql", "telesale");
  if (error) return error;

  const { id } = await params;
  const leadId = Number(id);
  if (!Number.isInteger(leadId)) return jsonError(400, "invalid_lead_id");

  const lead = await db.query.leads.findFirst({ where: eq(leads.id, leadId) });
  if (!lead) return jsonError(404, "lead_not_found");

  if (user.role === "telesale" && lead.assignedTo !== user.id) {
    return jsonError(403, "not_your_lead");
  }
  if (user.role === "ql") {
    const memberIds = await getMemberProjectIds(user.id);
    if (!memberIds.includes(lead.projectId)) {
      return jsonError(403, "not_member_of_project");
    }
  }

  const body = await req.json().catch(() => null);
  const status: unknown = body?.status;
  if (
    typeof status !== "string" ||
    !(SETTABLE as string[]).includes(status)
  ) {
    return jsonError(400, "invalid_status");
  }

  const henLaiAt = parseDateField(body?.henLaiAt);
  if (henLaiAt === "invalid") return jsonError(400, "invalid_henLaiAt");

  const realValue: unknown = body?.realValue;
  if (
    realValue !== undefined &&
    realValue !== null &&
    !Number.isFinite(Number(realValue))
  ) {
    return jsonError(400, "invalid_realValue");
  }

  const note: unknown = body?.note;
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(leads)
      .set({
        status: status as (typeof SETTABLE)[number],
        ...(henLaiAt !== undefined && { henLaiAt }),
        ...(realValue !== undefined && {
          realValue: realValue === null ? null : Number(realValue),
        }),
        ...(typeof note === "string" && note.trim() && { note: note.trim() }),
        updatedAt: now,
      })
      .where(eq(leads.id, lead.id));

    await tx.insert(leadActivities).values({
      leadId: lead.id,
      userId: user.id,
      type: "doi_trang_thai",
      content: `${lead.status} → ${status}`,
    });
    if (typeof note === "string" && note.trim()) {
      await tx.insert(leadActivities).values({
        leadId: lead.id,
        userId: user.id,
        type: "note",
        content: note.trim(),
      });
    }
  });

  return NextResponse.json({ ok: true, leadId: lead.id, status });
}
