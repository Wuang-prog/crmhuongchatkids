import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { blockedWholesale } from "@/lib/wholesale";

/**
 * MỤC 11 — Đánh dấu đã giao THỦ CÔNG (trường hợp giao rồi mà chưa/không thu COD: CK
 * trước, COD về sau…). Set leads.delivered_at (coalesce, không đè mốc cũ) để lead đủ
 * điều kiện vào hàng chờ resale. admin/ql (member project). Body: { delivered: boolean }.
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user, error } = await requireApiUser("admin", "ql");
    if (error) return error;

    const { id } = await params;
    const leadId = Number(id);
    if (!Number.isInteger(leadId)) return jsonError(400, "invalid_lead_id");

    const lead = await db.query.leads.findFirst({ where: eq(leads.id, leadId) });
    if (!lead) return jsonError(404, "lead_not_found");
    // KHÁCH SỈ: sếp giữ riêng — chặn cả khi lead đang gán cho chính người gọi API.
    if (blockedWholesale(user, lead)) return jsonError(403, "forbidden");

    if (user.role === "ql") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(lead.projectId)) {
        return jsonError(403, "not_member_of_project");
      }
    }
    if (lead.status !== "chot" && lead.status !== "len_don") {
      return jsonError(400, "lead_not_closed");
    }

    const body = await req.json().catch(() => null);
    const delivered = body?.delivered !== false; // mặc định true
    const now = new Date();

    await db.transaction(async (tx) => {
      await tx
        .update(leads)
        .set(
          delivered
            ? { deliveredAt: sql`coalesce(${leads.deliveredAt}, ${now})`, updatedAt: now }
            : { deliveredAt: null, updatedAt: now },
        )
        .where(eq(leads.id, lead.id));
      await tx.insert(leadActivities).values({
        leadId: lead.id,
        userId: user.id,
        type: "note",
        content: delivered
          ? "Đánh dấu ĐÃ GIAO (thủ công)"
          : "Bỏ đánh dấu đã giao (thủ công)",
      });
    });

    return NextResponse.json({ ok: true, delivered });
  } catch (e) {
    console.error("mark delivered error:", e);
    return jsonError(500, "internal_error");
  }
}
