import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { canViewLead } from "@/lib/scope";

/**
 * Lấy toàn bộ GHI CHÚ + LẦN GỌI của 1 lead (type note + cham_soc + goi), mới nhất trước,
 * để xem nhanh ngoài danh sách (popup card). Quyền = canViewLead (admin/ql project ·
 * sale/resale lead của mình) — KHÔNG nới scope. Append-only nên KHÔNG sót lịch sử.
 */
export async function GET(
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
      columns: { id: true, projectId: true, assignedTo: true, resaleUserId: true },
    });
    if (!lead) return jsonError(404, "lead_not_found");

    const memberIds =
      user.role === "admin" ? [] : await getMemberProjectIds(user.id);
    if (!canViewLead(user, lead, memberIds)) return jsonError(403, "forbidden");

    const rows = await db.query.leadActivities.findMany({
      where: and(
        eq(leadActivities.leadId, leadId),
        inArray(leadActivities.type, ["note", "cham_soc", "goi"]),
      ),
      orderBy: (a, { desc: d }) => d(a.createdAt),
      limit: 300,
      with: { user: { columns: { displayName: true } } },
    });

    const notes = rows.map((a) => ({
      id: a.id,
      type: a.type,
      content: a.content ?? "",
      userName: a.user?.displayName ?? "Hệ thống",
      createdAt: a.createdAt.toISOString(),
    }));

    return NextResponse.json({ ok: true, notes });
  } catch (e) {
    console.error("notes error:", e);
    return jsonError(500, "internal_error");
  }
}
