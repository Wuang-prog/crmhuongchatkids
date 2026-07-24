import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { blockedWholesale } from "@/lib/wholesale";

/** Ghi activity 'goi' khi bấm nút gọi. */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user, error } = await requireApiUser();
    if (error) return error;

    const { id } = await params;
    const leadId = Number(id);
    if (!Number.isInteger(leadId)) return jsonError(400, "invalid_lead_id");

    const lead = await db.query.leads.findFirst({
      where: eq(leads.id, leadId),
    });
    if (!lead) return jsonError(404, "lead_not_found");
    // KHÁCH SỈ: sếp giữ riêng — chặn cả khi lead đang gán cho chính người gọi API.
    if (blockedWholesale(user, lead)) return jsonError(403, "forbidden");

    // sale/resale chỉ gọi lead của mình (assigned_to hoặc resale_user_id)
    if (
      (user.role === "sale" || user.role === "resale") &&
      lead.assignedTo !== user.id &&
      lead.resaleUserId !== user.id
    ) {
      return jsonError(403, "not_your_lead");
    }
    if (user.role !== "admin") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(lead.projectId)) {
        return jsonError(403, "not_member_of_project");
      }
    }

    await db.insert(leadActivities).values({
      leadId: lead.id,
      userId: user.id,
      type: "goi",
      content: `Bấm gọi ${lead.phone}`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("call error:", e);
    return jsonError(500, "internal_error");
  }
}
