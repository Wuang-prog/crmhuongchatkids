import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, users } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";

const MAX_BATCH = 200;

/**
 * QL/Admin chia số TAY: gán 1..N lead cho 1 telesale trong 1 lệnh.
 * Body: { leadIds: number[], telesaleId: number }
 */
export async function POST(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql");
    if (error) return error;

    const body = await req.json().catch(() => null);
    const rawIds: unknown = body?.leadIds;
    const telesaleId: unknown = body?.telesaleId;
    if (
      !Array.isArray(rawIds) ||
      rawIds.length === 0 ||
      !rawIds.every((id) => Number.isInteger(id)) ||
      !Number.isInteger(telesaleId)
    ) {
      return jsonError(400, "leadIds_and_telesaleId_required");
    }
    const leadIds = [...new Set(rawIds as number[])];
    if (leadIds.length > MAX_BATCH) return jsonError(400, "too_many_leads");

    const telesale = await db.query.users.findFirst({
      where: eq(users.id, telesaleId as number),
    });
    if (!telesale || telesale.role !== "sale" || !telesale.active) {
      return jsonError(400, "telesale_invalid_or_inactive");
    }

    const targetLeads = await db.query.leads.findMany({
      where: inArray(leads.id, leadIds),
    });
    if (targetLeads.length !== leadIds.length) {
      return jsonError(400, "some_leads_not_found");
    }

    // Không gán lại lead ĐÃ CHỐT/LÊN ĐƠN: chốt tự set resale_user_id = người chốt;
    // đổi assigned_to sẽ tách lệch assigned_to vs resale_user_id (cùng họ lỗi recall).
    if (targetLeads.some((l) => l.status === "chot" || l.status === "len_don")) {
      return jsonError(400, "cannot_assign_closed_lead");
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
      await tx
        .update(leads)
        .set({ assignedTo: telesale.id, assignedAt: now, updatedAt: now })
        // guard status trong DB: nếu lead vừa bị chốt song song thì KHÔNG gán (atomic)
        .where(
          and(
            inArray(leads.id, leadIds),
            notInArray(leads.status, ["chot", "len_don"]),
          ),
        );
      // Chỉ lead đang nằm hàng chờ mới sang 'moi' — điều kiện chạy trong DB,
      // không dùng status đã đọc trước đó (tránh ghi đè thay đổi song song)
      await tx
        .update(leads)
        .set({ status: "moi" })
        .where(and(inArray(leads.id, leadIds), eq(leads.status, "cho_chia")));
      await tx.insert(leadActivities).values(
        leadIds.map((id) => ({
          leadId: id,
          userId: user.id,
          type: "chia" as const,
          content: `Chia cho ${telesale.displayName} (${telesale.username})`,
        })),
      );
    });

    return NextResponse.json({ ok: true, assigned: leadIds.length });
  } catch (e) {
    console.error("assign error:", e);
    return jsonError(500, "internal_error");
  }
}
