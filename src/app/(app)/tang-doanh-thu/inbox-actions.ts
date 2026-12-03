"use server";

import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import { datTrangThaiInbox, docMotKhachInbox } from "@/lib/ai/inbox-tiem-nang";

type KetQua = { ok: true } | { ok: false; error: string };

/**
 * Khách inbox tiềm năng (03/12/2026): "Đã chăm" / "Bỏ qua" / hoàn lại. Người phụ trách khách, quản lý job, hoặc
 * đội page với khách chưa ai nhận.
 */
export async function capNhatKhachInbox(conversationId: number, trangThai: "da_cham" | "bo_qua" | "cho"): Promise<KetQua> {
  const user = await requireUser();
  if (!Number.isInteger(conversationId) || !["da_cham", "bo_qua", "cho"].includes(trangThai)) return { ok: false, error: "Dữ liệu không hợp lệ." };
  const r = await db.execute<{ project_id: number }>(sql`select project_id from inbox_tiem_nang where conversation_id = ${conversationId}`);
  const projectId = r.rows[0] ? Number(r.rows[0].project_id) : null;
  if (projectId == null) return { ok: false, error: "Không tìm thấy khách." };
  if (user.role !== "admin" && !(await getMemberProjectIds(user.id)).includes(projectId)) return { ok: false, error: "Không có quyền." };
  const k = await docMotKhachInbox(projectId, conversationId);
  if (!k) return { ok: false, error: "Khách không còn trong danh sách." };
  const duoc =
    user.role === "admin" ||
    user.role === "ql" ||
    k.chuUid === user.id ||
    (k.chuUid == null && (user.role === "cskh" || user.role === "sale_page"));
  if (!duoc) return { ok: false, error: "Khách này do người khác phụ trách." };
  await datTrangThaiInbox(conversationId, trangThai, user.id);
  revalidatePath("/tang-doanh-thu");
  return { ok: true };
}
