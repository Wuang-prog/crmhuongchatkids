import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, users } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { hideWholesaleCond } from "@/lib/wholesale";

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
    if (!fromUser || fromUser.role !== "sale") {
      return jsonError(400, "from_user_not_telesale");
    }

    let toUser = null;
    if (toUserId !== null) {
      toUser = await db.query.users.findFirst({
        where: eq(users.id, toUserId as number),
      });
      if (!toUser || toUser.role !== "sale" || !toUser.active) {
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
        // KHÁCH SỈ: bỏ ra khỏi mẻ thu hồi của QL — lead này do sếp tự quản, không nằm
        // trong luồng điều phối telesale.
        hideWholesaleCond(user),
      ),
      columns: { id: true },
    });
    if (pending.length === 0) {
      return NextResponse.json({ ok: true, recalled: 0 });
    }
    const ids = pending.map((l) => l.id);
    const now = new Date();

    // Guard status TRONG DB (atomic): chỉ thu hồi lead CÒN treo. Nếu sale vừa chốt
    // 1 lead giữa lúc đọc `pending` và transaction, guard này bỏ qua nó → KHÔNG đè
    // mất bản chốt. .returning() cho biết lead nào thực sự bị thu hồi để ghi activity.
    let recalledIds: number[] = [];
    await db.transaction(async (tx) => {
      const guard = and(
        inArray(leads.id, ids),
        inArray(leads.status, [...PENDING_STATUSES]),
      );
      const updated = toUser
        ? await tx
            .update(leads)
            .set({ assignedTo: toUser.id, assignedAt: now, updatedAt: now })
            .where(guard)
            .returning({ id: leads.id })
        : await tx
            .update(leads)
            .set({
              assignedTo: null,
              assignedAt: null,
              status: "cho_chia",
              updatedAt: now,
            })
            .where(guard)
            .returning({ id: leads.id });
      recalledIds = updated.map((r) => r.id);
      if (recalledIds.length > 0) {
        await tx.insert(leadActivities).values(
          recalledIds.flatMap((id) => [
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
      }
    });

    return NextResponse.json({ ok: true, recalled: recalledIds.length });
  } catch (e) {
    console.error("recall error:", e);
    return jsonError(500, "internal_error");
  }
}
