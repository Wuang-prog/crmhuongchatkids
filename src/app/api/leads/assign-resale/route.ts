import { NextRequest, NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, users } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";

/**
 * QL/Admin gán lead đã chốt (hàng chờ resale) cho 1 nhân viên resale.
 * Body: { leadIds: number[], resaleUserId: number }
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql");
  if (error) return error;

  const body = await req.json().catch(() => null);
  const leadIds: unknown = body?.leadIds;
  const resaleUserId: unknown = body?.resaleUserId;
  if (
    !Array.isArray(leadIds) ||
    leadIds.length === 0 ||
    !leadIds.every((id) => Number.isInteger(id)) ||
    !Number.isInteger(resaleUserId)
  ) {
    return jsonError(400, "leadIds_and_resaleUserId_required");
  }

  const resaleUser = await db.query.users.findFirst({
    where: eq(users.id, resaleUserId as number),
  });
  if (!resaleUser || resaleUser.role !== "resale" || !resaleUser.active) {
    return jsonError(400, "resale_user_invalid_or_inactive");
  }

  const targetLeads = await db.query.leads.findMany({
    where: inArray(leads.id, leadIds as number[]),
  });
  if (targetLeads.length !== leadIds.length) {
    return jsonError(400, "some_leads_not_found");
  }
  // Chỉ lead đã chốt/lên đơn mới vào tay resale
  const notClosed = targetLeads.filter(
    (l) => l.status !== "chot" && l.status !== "len_don",
  );
  if (notClosed.length > 0) {
    return jsonError(
      400,
      `leads_not_closed: ${notClosed.map((l) => l.id).join(",")}`,
    );
  }

  const projectIds = [...new Set(targetLeads.map((l) => l.projectId))];
  if (user.role === "ql") {
    const memberIds = await getMemberProjectIds(user.id);
    if (!projectIds.every((pid) => memberIds.includes(pid))) {
      return jsonError(403, "not_member_of_project");
    }
  }
  const resaleProjects = await getMemberProjectIds(resaleUser.id);
  if (!projectIds.every((pid) => resaleProjects.includes(pid))) {
    return jsonError(400, "resale_user_not_member_of_project");
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    for (const lead of targetLeads) {
      await tx
        .update(leads)
        .set({ resaleUserId: resaleUser.id, updatedAt: now })
        .where(eq(leads.id, lead.id));
      await tx.insert(leadActivities).values({
        leadId: lead.id,
        userId: user.id,
        type: "giao_resale",
        content: `Giao resale cho ${resaleUser.displayName} (${resaleUser.username})`,
      });
    }
  });

  return NextResponse.json({ ok: true, assigned: targetLeads.length });
}
