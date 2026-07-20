import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, users } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";

// Lead "treo" = chưa đi tới kết cục
const PENDING_STATUSES = ["moi", "dang_goi", "hen_lai"] as const;

/**
 * Thu hồi lead treo của 1 telesale trong 1 project, rồi:
 * - toUserId != null → gán ngay cho telesale khác (activity thu_hoi + chia)
 * - toUserId == null → trả về hàng chờ cho_chia (activity thu_hoi)
 * Body: { projectId, fromUserId, toUserId? }
 */
export async function POST(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql");
    if (error) return error;

    const body = await req.json().catch(() => null);
    const projectId: unknown = body?.projectId;
    const fromUserId: unknown = body?.fromUserId;
    const toUserId: unknown = body?.toUserId ?? null;
    if (
      !Number.isInteger(projectId) ||
      !Number.isInteger(fromUserId) ||
      (toUserId !== null && !Number.isInteger(toUserId))
    ) {
      return jsonError(400, "projectId_and_fromUserId_required");
    }
    if (toUserId === fromUserId) return jsonError(400, "same_user");

    if (user.role === "ql") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(projectId as number)) {
        return jsonError(403, "not_member_of_project");
      }
    }

    const fromUser = await db.query.users.findFirst({
      where: eq(users.id, fromUserId as number),
    });
    if (!fromUser || fromUser.role !== "telesale") {
      return jsonError(400, "from_user_not_telesale");
    }

    let toUser = null;
    if (toUserId !== null) {
      toUser = await db.query.users.findFirst({
        where: eq(users.id, toUserId as number),
      });
      if (!toUser || toUser.role !== "telesale" || !toUser.active) {
        return jsonError(400, "to_user_invalid_or_inactive");
      }
      const toProjects = await getMemberProjectIds(toUser.id);
      if (!toProjects.includes(projectId as number)) {
        return jsonError(400, "to_user_not_member_of_project");
      }
    }

    const pending = await db.query.leads.findMany({
      where: and(
        eq(leads.projectId, projectId as number),
        eq(leads.assignedTo, fromUserId as number),
        inArray(leads.status, [...PENDING_STATUSES]),
      ),
      columns: { id: true },
    });
    if (pending.length === 0) {
      return NextResponse.json({ ok: true, recalled: 0 });
    }
    const ids = pending.map((l) => l.id);
    const now = new Date();

    await db.transaction(async (tx) => {
      if (toUser) {
        await tx
          .update(leads)
          .set({ assignedTo: toUser.id, assignedAt: now, updatedAt: now })
          .where(inArray(leads.id, ids));
      } else {
        await tx
          .update(leads)
          .set({
            assignedTo: null,
            assignedAt: null,
            status: "cho_chia",
            updatedAt: now,
          })
          .where(inArray(leads.id, ids));
      }
      await tx.insert(leadActivities).values(
        ids.flatMap((id) => [
          {
            leadId: id,
            userId: user.id,
            type: "thu_hoi" as const,
            content: `Thu hồi từ ${fromUser.displayName} (${fromUser.username})`,
          },
          ...(toUser
            ? [
                {
                  leadId: id,
                  userId: user.id,
                  type: "chia" as const,
                  content: `Chia lại cho ${toUser.displayName} (${toUser.username})`,
                },
              ]
            : []),
        ]),
      );
    });

    return NextResponse.json({ ok: true, recalled: ids.length });
  } catch (e) {
    console.error("recall error:", e);
    return jsonError(500, "internal_error");
  }
}
