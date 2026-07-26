import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { blockedWholesale } from "@/lib/wholesale";

/**
 * Gắn / bỏ SAO ưu tiên cho lead (lead nóng → sắp lên đầu danh sách gọi + lọc riêng).
 * Dùng chung ở cấp lead (cả đội thấy). Body: { starred: boolean }
 * Quyền: sale lead mình gọi/chăm · ql/admin trong project. Chặn khách sỉ với non-admin.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user, error } = await requireApiUser("admin", "ql", "sale", "resale");
    if (error) return error;

    const { id } = await params;
    const leadId = Number(id);
    if (!Number.isInteger(leadId)) return jsonError(400, "invalid_lead_id");

    const lead = await db.query.leads.findFirst({ where: eq(leads.id, leadId) });
    if (!lead) return jsonError(404, "lead_not_found");
    if (blockedWholesale(user, lead)) return jsonError(403, "forbidden");

    // sale/resale chỉ thao tác lead của mình; ql/admin trong project là member.
    if (user.role === "sale" || user.role === "resale") {
      if (lead.assignedTo !== user.id && lead.resaleUserId !== user.id) {
        return jsonError(403, "not_your_lead");
      }
    }
    if (user.role !== "admin") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(lead.projectId)) {
        return jsonError(403, "not_member_of_project");
      }
    }

    const body = await req.json().catch(() => null);
    const starred = Boolean(body?.starred);
    const now = new Date();

    await db.transaction(async (tx) => {
      await tx
        .update(leads)
        .set({ starred, starredAt: starred ? now : null, updatedAt: now })
        .where(eq(leads.id, leadId));
      await tx.insert(leadActivities).values({
        leadId,
        userId: user.id,
        type: "note",
        content: starred ? "★ Đánh dấu ưu tiên" : "Bỏ đánh dấu ưu tiên",
      });
    });

    return NextResponse.json({ ok: true, starred });
  } catch (e) {
    console.error("star error:", e);
    return jsonError(500, "internal_error");
  }
}
