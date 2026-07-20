import { NextRequest, NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, users } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";

/**
 * QL/Admin chia số TAY: gán 1..N lead cho 1 telesale trong 1 lệnh.
 * Body: { leadIds: number[], telesaleId: number }
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql");
  if (error) return error;

  const body = await req.json().catch(() => null);
  const leadIds: unknown = body?.leadIds;
  const telesaleId: unknown = body?.telesaleId;
  if (
    !Array.isArray(leadIds) ||
    leadIds.length === 0 ||
    !leadIds.every((id) => Number.isInteger(id)) ||
    !Number.isInteger(telesaleId)
  ) {
    return jsonError(400, "leadIds_and_telesaleId_required");
  }

  const telesale = await db.query.users.findFirst({
    where: eq(users.id, telesaleId as number),
  });
  if (!telesale || telesale.role !== "telesale" || !telesale.active) {
    return jsonError(400, "telesale_invalid_or_inactive");
  }

  const targetLeads = await db.query.leads.findMany({
    where: inArray(leads.id, leadIds as number[]),
  });
  if (targetLeads.length !== leadIds.length) {
    return jsonError(400, "some_leads_not_found");
  }

  const projectIds = [...new Set(targetLeads.map((l) => l.projectId))];

  // QL chỉ thao tác trong project mình là member
  if (user.role === "ql") {
    const memberIds = await getMemberProjectIds(user.id);
    if (!projectIds.every((pid) => memberIds.includes(pid))) {
      return jsonError(403, "not_member_of_project");
    }
  }
  // Telesale nhận số phải là member của mọi project liên quan
  const telesaleProjects = await getMemberProjectIds(telesale.id);
  if (!projectIds.every((pid) => telesaleProjects.includes(pid))) {
    return jsonError(400, "telesale_not_member_of_project");
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    for (const lead of targetLeads) {
      await tx
        .update(leads)
        .set({
          assignedTo: telesale.id,
          assignedAt: now,
          // đang nằm hàng chờ thì vào 'moi'; đang trạng thái khác (chia lại) giữ nguyên
          status: lead.status === "cho_chia" ? "moi" : lead.status,
          updatedAt: now,
        })
        .where(eq(leads.id, lead.id));
      await tx.insert(leadActivities).values({
        leadId: lead.id,
        userId: user.id,
        type: "chia",
        content: `Chia cho ${telesale.displayName} (${telesale.username})`,
      });
    }
  });

  return NextResponse.json({ ok: true, assigned: targetLeads.length });
}
