import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, shippingOrders } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { dieuKienDonXemDuoc, chiSdtVoiKhach, laNguoiCham, locNhatKy } from "@/lib/pham-vi-don";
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
      // wholesale BẮT BUỘC: canViewLead chặn khách sỉ dựa vào cờ này — thiếu nó thì
      // telesale/QL đọc được lịch sử note khách sỉ qua API dù đã ẩn khỏi màn hình.
      columns: {
        id: true,
        projectId: true,
        assignedTo: true,
        resaleUserId: true,
        wholesale: true,
        sourceMeta: true,
      },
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

    // Ghi chú của người khác: che số tiền với người không phải admin (28/09/2026).
    // Mã đơn người xem được thấy — dòng nhắc đơn khác bị ẩn (lib/pham-vi-don.ts).
    const donCuaToi = await db
      .select({ ma: shippingOrders.nhanhOrderId })
      .from(shippingOrders)
      .where(
        and(
          eq(shippingOrders.leadId, leadId),
          await dieuKienDonXemDuoc(user, "shipping_orders"),
        ),
      );
    const notes = (await locNhatKy(
      user,
      rows,
      donCuaToi.map((d) => d.ma),
      await chiSdtVoiKhach(user, lead),
      laNguoiCham(user, lead),
    )).map((a) => ({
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

/**
 * Ghi 1 GHI CHÚ nhanh cho lead (type "note") — dùng cho "ghi chú mẫu 1 chạm" + ghi nhanh
 * trên thẻ lead, KHÔNG đổi trạng thái. Quyền = canViewLead (đã chặn khách sỉ với non-admin).
 * Body: { content: string }
 */
export async function POST(
  req: NextRequest,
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
      columns: {
        id: true,
        projectId: true,
        assignedTo: true,
        resaleUserId: true,
        wholesale: true,
        sourceMeta: true,
      },
    });
    if (!lead) return jsonError(404, "lead_not_found");

    const memberIds =
      user.role === "admin" ? [] : await getMemberProjectIds(user.id);
    if (!canViewLead(user, lead, memberIds)) return jsonError(403, "forbidden");

    const body = await req.json().catch(() => null);
    const content =
      typeof body?.content === "string" ? body.content.trim().slice(0, 2000) : "";
    if (!content) return jsonError(400, "content_required");

    const [row] = await db
      .insert(leadActivities)
      .values({ leadId, userId: user.id, type: "note", content })
      .returning({ id: leadActivities.id, createdAt: leadActivities.createdAt });

    return NextResponse.json({ ok: true, id: row.id });
  } catch (e) {
    console.error("notes POST error:", e);
    return jsonError(500, "internal_error");
  }
}
