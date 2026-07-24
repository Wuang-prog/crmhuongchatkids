import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, users } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { blockedWholesale } from "@/lib/wholesale";

const PENDING_STATUSES = ["moi", "dang_goi", "hen_lai"] as const;
const MAX_BATCH = 200;

/**
 * Thu hồi LẺ các lead được CHỌN (chia nhầm 1-2 số → rút đúng số đó), rồi:
 * - toUserId != null → chia lại cho 1 sale khác; toUserId == null → về hàng chờ.
 * Body: { leadIds: number[], toUserId?: number|null }
 * - admin/ql (member project của mọi lead). CHẶN lead đã chot/len_don (báo id rõ).
 */
export async function POST(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql");
    if (error) return error;

    const body = await req.json().catch(() => null);
    const rawIds: unknown = body?.leadIds;
    const toUserId: unknown = body?.toUserId ?? null;
    if (
      !Array.isArray(rawIds) ||
      rawIds.length === 0 ||
      !rawIds.every((id) => Number.isInteger(id)) ||
      (toUserId !== null && !Number.isInteger(toUserId))
    ) {
      return jsonError(400, "leadIds_required");
    }
    const leadIds = [...new Set(rawIds as number[])];
    if (leadIds.length > MAX_BATCH) return jsonError(400, "too_many_leads");

    const targetLeads = await db.query.leads.findMany({
      where: inArray(leads.id, leadIds),
      columns: {
        id: true,
        projectId: true,
        status: true,
        assignedTo: true,
        wholesale: true,
      },
    });
    if (targetLeads.length !== leadIds.length) {
      return jsonError(400, "some_leads_not_found");
    }

    // KHÁCH SỈ: sếp giữ riêng — không cho chia/thu hồi hàng loạt kéo lead khách sỉ ra
    // cho telesale. Chặn cả mẻ để người thao tác biết mình vừa chạm phải, thay vì lặng
    // lẽ bỏ bớt vài dòng.
    if (targetLeads.some((l) => blockedWholesale(user, l))) {
      return jsonError(403, "wholesale_lead_forbidden");
    }

    // CHẶN thu hồi lead đã chốt (cùng họ lỗi race) — báo rõ id.
    const closed = targetLeads.filter(
      (l) => l.status === "chot" || l.status === "len_don",
    );
    if (closed.length > 0) {
      return jsonError(
        400,
        `cannot_recall_closed_lead: ${closed.map((l) => l.id).join(",")}`,
      );
    }

    const projectIds = [...new Set(targetLeads.map((l) => l.projectId))];
    if (user.role === "ql") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!projectIds.every((pid) => memberIds.includes(pid))) {
        return jsonError(403, "not_member_of_project");
      }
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
      if (!projectIds.every((pid) => toProjects.includes(pid))) {
        return jsonError(400, "to_user_not_member_of_project");
      }
    }

    const now = new Date();
    // Chỉ thu hồi lead CÒN treo + đang có người giữ (bỏ qua cho_chia/đã đổi song song).
    // Guard status trong WHERE (atomic) + .returning để ghi đúng lead thực sự thu hồi.
    let recalledIds: number[] = [];
    await db.transaction(async (tx) => {
      const guard = and(
        inArray(leads.id, leadIds),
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
              content: toUser ? "Thu hồi lẻ để chia lại" : "Thu hồi lẻ về hàng chờ",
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
    console.error("recall-selected error:", e);
    return jsonError(500, "internal_error");
  }
}
