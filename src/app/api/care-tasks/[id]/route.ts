import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { careTasks, leadActivities, leads } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { blockedWholesale } from "@/lib/wholesale";
import { MocCham, NHAN_MOC } from "@/lib/viec-cham";

/**
 * Đánh dấu một việc chăm: đã gọi xong, hoặc bỏ qua.
 * Body: { status: "xong" | "bo_qua" }
 *
 * Không tự gán người chăm: ai gọi thì ghi tên người đó vào doneBy, còn resale_user_id
 * của lead vẫn do QL chia tay như cũ (nguyên tắc "không tự động chia lead").
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user, error } = await requireApiUser("admin", "ql", "sale", "resale");
    if (error) return error;

    const { id } = await params;
    const taskId = Number(id);
    if (!Number.isInteger(taskId)) return jsonError(400, "invalid_task_id");

    const body = await req.json().catch(() => null);
    const status: unknown = body?.status;
    if (status !== "xong" && status !== "bo_qua") {
      return jsonError(400, "invalid_status");
    }

    const task = await db.query.careTasks.findFirst({
      where: eq(careTasks.id, taskId),
    });
    if (!task) return jsonError(404, "task_not_found");

    const lead = await db.query.leads.findFirst({
      where: eq(leads.id, task.leadId),
    });
    if (!lead) return jsonError(404, "lead_not_found");
    if (blockedWholesale(user, lead)) return jsonError(403, "forbidden");

    // Lead ĐÃ có người chăm thì chỉ người đó (hoặc QL/admin) được đóng việc — tránh
    // hai người cùng gọi một khách. Lead CHƯA có ai chăm thì để ngỏ cho cả đội nhận,
    // vì 3.153 khách đã giao hiện không thuộc về ai; khoá lại là không ai gọi được.
    if (
      (user.role === "sale" || user.role === "resale") &&
      lead.resaleUserId != null &&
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

    await db
      .update(careTasks)
      .set({ status, doneAt: new Date(), doneBy: user.id })
      .where(eq(careTasks.id, taskId));

    const nhan = NHAN_MOC[task.moc as MocCham] ?? `mốc ${task.moc}`;
    await db.insert(leadActivities).values({
      leadId: task.leadId,
      userId: user.id,
      type: "note",
      content: `${status === "xong" ? "Đã chăm" : "Bỏ qua"} mốc ${task.moc} ngày — ${nhan}`,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return jsonError(500, "server_error");
  }
}
