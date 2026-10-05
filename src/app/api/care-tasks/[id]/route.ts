import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { careTasks, leadActivities, leads } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { blockedWholesale } from "@/lib/wholesale";
import { MocCham, NHAN_MOC } from "@/lib/viec-cham";
import { laChamChung } from "@/lib/cham-chung";

/**
 * Cập nhật một việc chăm.
 * Body: { status: "cho" | "da_lien_he" | "xong" | "bo_qua", phanHoi?: string }
 *   cho = Chưa làm · da_lien_he = Đã liên hệ, chờ phản hồi · xong = Hoàn thành (28/09/2026
 *   — tab "Việc cần làm hôm nay"); bo_qua giữ cho màn cũ. `phanHoi` = khách trả lời gì.
 *
 * Không tự gán người chăm: ai gọi thì ghi tên người đó vào doneBy, còn resale_user_id
 * của lead vẫn do QL chia tay như cũ (nguyên tắc "không tự động chia lead").
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user, error } = await requireApiUser("admin", "ql", "sale", "resale", "cskh");
    if (error) return error;

    const { id } = await params;
    const taskId = Number(id);
    if (!Number.isInteger(taskId)) return jsonError(400, "invalid_task_id");

    const body = await req.json().catch(() => null);
    const status: unknown = body?.status;
    if (status !== "cho" && status !== "da_lien_he" && status !== "xong" && status !== "bo_qua") {
      return jsonError(400, "invalid_status");
    }
    const phanHoi =
      typeof body?.phanHoi === "string" ? body.phanHoi.trim().slice(0, 2000) : undefined;

    const task = await db.query.careTasks.findFirst({
      where: eq(careTasks.id, taskId),
    });
    if (!task) return jsonError(404, "task_not_found");

    const lead = await db.query.leads.findFirst({
      where: eq(leads.id, task.leadId),
    });
    if (!lead) return jsonError(404, "lead_not_found");
    if (blockedWholesale(user, lead)) return jsonError(403, "forbidden");

    // 28/09/2026 — PHÂN CÔNG: nhân viên chỉ cập nhật việc của khách mình phụ trách
    // (resale_user_id). Khách chưa có ai phụ trách nằm ở "Chờ phân công" — QL/admin chia
    // trước; nhân viên không tự nhận qua đổi ID.
    // 05/10/2026 — JOB CHĂM CHUNG (HC COS, lib/cham-chung.ts): khách chưa ai phụ trách thì
    // cả đội cập nhật được việc (ai làm ghi người đó).
    if (
      (user.role === "sale" || user.role === "resale" || user.role === "cskh") &&
      lead.resaleUserId !== user.id &&
      !(lead.resaleUserId == null && (await laChamChung(lead.projectId)))
    ) {
      return jsonError(403, "not_your_lead");
    }
    if (user.role !== "admin") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(lead.projectId)) {
        return jsonError(403, "not_member_of_project");
      }
    }

    const ketThuc = status === "xong" || status === "bo_qua";
    await db
      .update(careTasks)
      .set({
        status,
        doneAt: ketThuc ? new Date() : null,
        doneBy: ketThuc ? user.id : null,
        ...(phanHoi !== undefined ? { phanHoi: phanHoi || null } : {}),
        capNhatLuc: new Date(),
        capNhatBoi: user.id,
      })
      .where(eq(careTasks.id, taskId));

    const nhan = NHAN_MOC[task.moc as MocCham] ?? `mốc ${task.moc}`;
    const TEN_TT = {
      cho: "Chưa làm",
      da_lien_he: "Đã liên hệ, chờ phản hồi",
      xong: "Hoàn thành",
      bo_qua: "Bỏ qua",
    } as const;
    await db.insert(leadActivities).values({
      leadId: task.leadId,
      userId: user.id,
      type: "cham_soc",
      content:
        `Chăm mốc ${task.moc} ngày — ${TEN_TT[status]}` +
        (phanHoi ? ` · Khách: ${phanHoi}` : status === "xong" || status === "bo_qua" ? ` · ${nhan}` : ""),
    });

    return NextResponse.json({ ok: true });
  } catch {
    return jsonError(500, "server_error");
  }
}
