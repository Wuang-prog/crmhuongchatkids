import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, users } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { blockedWholesale } from "@/lib/wholesale";
import { laDoiBan } from "@/lib/vai-tro";

const MAX_BATCH = 200;

/**
 * QL/Admin chia số TAY. Body: { leadIds: number[], telesaleId: number }
 * - telesaleId = id 1 sale → chia cho sale đó.
 * - telesaleId = chính mình (QL/admin) → "Nhận về tôi" (QL vừa quản vừa gọi).
 * - chiHangCho: true (01/12/2026, phương án chia của SIMI) → CHỈ gán lead còn ở hàng chờ (cho_chia);
 *   phương án lập trước vài phút, lead đã có người chia tay trong lúc đó thì bỏ qua, không cướp.
 */
export async function POST(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql");
    if (error) return error;

    const body = await req.json().catch(() => null);
    const rawIds: unknown = body?.leadIds;
    const telesaleId: unknown = body?.telesaleId;
    const chiHangCho = body?.chiHangCho === true;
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

    // Tự nhận: người nhận = chính actor (đã qua requireApiUser admin/ql). Ngược lại
    // phải là 1 sale active. KHÔNG cho gán cho ql/admin/resale khác (chỉ tự nhận).
    const isSelf = telesaleId === user.id;
    let assignee = user;
    if (!isSelf) {
      const telesale = await db.query.users.findFirst({
        where: eq(users.id, telesaleId as number),
      });
      // 29/11/2026: người nhận = cả đội bán (sale · resale · sale_page · cskh) — HCMAB
      // không còn tài khoản `sale`, hàng chờ chia cho CSKH + Sale page (lib/scope.ts getNguoiNhanChia).
      if (!telesale || !laDoiBan(telesale.role) || !telesale.active) {
        return jsonError(400, "telesale_invalid_or_inactive");
      }
      assignee = telesale;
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

    // Không gán lại lead ĐÃ CHỐT/LÊN ĐƠN: đổi assigned_to sẽ tách lệch assigned_to vs
    // resale_user_id (cùng họ lỗi recall).
    if (targetLeads.some((l) => l.status === "chot" || l.status === "len_don")) {
      return jsonError(400, "cannot_assign_closed_lead");
    }

    const projectIds = [...new Set(targetLeads.map((l) => l.projectId))];

    // QL chỉ thao tác trong project mình là member (áp cho cả tự nhận: QL nhận lead
    // project mình). Admin toàn quyền.
    if (user.role === "ql") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!projectIds.every((pid) => memberIds.includes(pid))) {
        return jsonError(403, "not_member_of_project");
      }
    }
    // Người nhận là SALE khác → phải là member mọi project liên quan. Tự nhận thì
    // membership đã được check ở trên (QL) / admin toàn quyền.
    if (!isSelf) {
      const telesaleProjects = await getMemberProjectIds(assignee.id);
      if (!projectIds.every((pid) => telesaleProjects.includes(pid))) {
        return jsonError(400, "telesale_not_member_of_project");
      }
    }

    const now = new Date();
    let assignedIds: number[] = [];
    await db.transaction(async (tx) => {
      // guard status trong DB: nếu lead vừa bị chốt song song thì KHÔNG gán (atomic).
      // .returning() → chỉ ghi activity "chia" + đếm cho lead THẬT SỰ được gán (tránh log
      // sai "Chia cho X" trên lead bị guard bỏ qua + số assigned thổi phồng).
      const rows = await tx
        .update(leads)
        .set({ assignedTo: assignee.id, assignedAt: now, updatedAt: now })
        .where(
          and(
            inArray(leads.id, leadIds),
            chiHangCho ? eq(leads.status, "cho_chia") : notInArray(leads.status, ["chot", "len_don"]),
          ),
        )
        .returning({ id: leads.id });
      assignedIds = rows.map((r) => r.id);
      // Chỉ lead đang nằm hàng chờ mới sang 'moi' — điều kiện chạy trong DB,
      // không dùng status đã đọc trước đó (tránh ghi đè thay đổi song song)
      await tx
        .update(leads)
        .set({ status: "moi" })
        .where(and(inArray(leads.id, assignedIds.length ? assignedIds : [-1]), eq(leads.status, "cho_chia")));
      if (assignedIds.length > 0) {
        await tx.insert(leadActivities).values(
          assignedIds.map((id) => ({
            leadId: id,
            userId: user.id,
            type: "chia" as const,
            content: isSelf
              ? `Nhận về ${assignee.displayName} (${assignee.username})`
              : `Chia cho ${assignee.displayName} (${assignee.username})`,
          })),
        );
      }
    });

    return NextResponse.json({ ok: true, assigned: assignedIds.length });
  } catch (e) {
    console.error("assign error:", e);
    return jsonError(500, "internal_error");
  }
}
