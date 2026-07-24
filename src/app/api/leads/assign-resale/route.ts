import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, users } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { blockedWholesale } from "@/lib/wholesale";
import { isResaleEligible } from "@/lib/resale-gate";

const MAX_BATCH = 200;

/**
 * QL/Admin gán lead đã chốt (hàng chờ resale) cho 1 nhân viên resale.
 * Body: { leadIds: number[], resaleUserId: number }
 */
export async function POST(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql");
    if (error) return error;

    const body = await req.json().catch(() => null);
    const rawIds: unknown = body?.leadIds;
    const resaleUserId: unknown = body?.resaleUserId;
    if (
      !Array.isArray(rawIds) ||
      rawIds.length === 0 ||
      !rawIds.every((id) => Number.isInteger(id)) ||
      !Number.isInteger(resaleUserId)
    ) {
      return jsonError(400, "leadIds_and_resaleUserId_required");
    }
    const leadIds = [...new Set(rawIds as number[])];
    if (leadIds.length > MAX_BATCH) return jsonError(400, "too_many_leads");

    const resaleUser = await db.query.users.findFirst({
      where: eq(users.id, resaleUserId as number),
    });
    // KIÊM NHIỆM: 1 tài khoản làm nhiều việc (vd telesale kiêm resale) → nhận cả sale/ql,
    // không chỉ 'resale'. VẪN chặn admin (tài khoản quản trị không ôm data chăm sóc).
    const CARE_ROLES = ["resale", "sale", "ql"] as const;
    if (
      !resaleUser ||
      !(CARE_ROLES as readonly string[]).includes(resaleUser.role) ||
      !resaleUser.active
    ) {
      return jsonError(400, "resale_user_invalid_or_inactive");
    }

    const targetLeads = await db.query.leads.findMany({
      where: inArray(leads.id, leadIds),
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
    // Chỉ giao resale lead ĐÃ GIAO (delivered_at). Chặn gán lead đã chốt nhưng chưa giao.
    // NGOẠI LỆ — ĐẢO SỐ (mục 17): lead đã nằm trong tay 1 resale rồi (resale_user_id có)
    // thì cho chuyển sang resale khác dù chưa giao; nó đã trong hệ chăm sóc, chặn ở đây
    // chỉ khiến khách đang chăm dở bị kẹt không đảo được.
    const notDelivered = targetLeads.filter(
      (l) => !isResaleEligible(l) && l.resaleUserId == null,
    );
    if (notDelivered.length > 0) {
      return jsonError(
        400,
        `leads_not_delivered: ${notDelivered.map((l) => l.id).join(",")}`,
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
    let assignedIds: number[] = [];
    await db.transaction(async (tx) => {
      // Điều kiện chot/len_don lặp lại trong WHERE — chặn race lead vừa bị đổi trạng thái.
      // .returning() → chỉ ghi activity + đếm cho lead thật sự được giao resale.
      const rows = await tx
        .update(leads)
        .set({
          resaleUserId: resaleUser.id,
          resaleAssignedAt: now, // mốc chia → báo cáo thưởng "lead được chia trong kỳ"
          updatedAt: now,
        })
        .where(
          and(
            inArray(leads.id, leadIds),
            inArray(leads.status, ["chot", "len_don"]),
          ),
        )
        .returning({ id: leads.id });
      assignedIds = rows.map((r) => r.id);
      if (assignedIds.length > 0) {
        await tx.insert(leadActivities).values(
          assignedIds.map((id) => ({
            leadId: id,
            userId: user.id,
            type: "giao_resale" as const,
            content: `Giao resale cho ${resaleUser.displayName} (${resaleUser.username})`,
          })),
        );
      }
    });

    return NextResponse.json({ ok: true, assigned: assignedIds.length });
  } catch (e) {
    console.error("assign-resale error:", e);
    return jsonError(500, "internal_error");
  }
}
