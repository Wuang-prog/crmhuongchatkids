// GỠ MỘT PAGE KHỎI JOB.
//
// Vì sao cần: nối bằng nick admin (quản lý cả chục page của agency) thì /me/accounts
// trả VỀ HẾT, và hệ thống gắn tất cả vào một job. Phải cho gỡ thủ công những page
// không thuộc job này — nếu không, một job ôm cả page của dự án khác.
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { channelAccounts, conversations, conversationMessages } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { getProjectRole, vaiTroDat, QUAN_LY_JOB } from "@/lib/scope";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "sale", "resale");
  if (error) return error;

  const body = await req.json().catch(() => null);
  const id = Number(body?.id);
  if (!Number.isInteger(id)) return jsonError(400, "thieu_id");

  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, id),
  });
  if (!tk) return jsonError(404, "khong_thay");

  // Chỉ quản trị job / QL của ĐÚNG job chứa page này mới gỡ được.
  const vaiTro = await getProjectRole(user, tk.projectId);
  if (!vaiTroDat(vaiTro, QUAN_LY_JOB)) return jsonError(403, "khong_du_quyen");

  // Xoá theo thứ tự khoá ngoại: tin nhắn → hội thoại → tài khoản kênh.
  const hoiThoai = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(eq(conversations.channelAccountId, id));
  for (const h of hoiThoai) {
    await db
      .delete(conversationMessages)
      .where(eq(conversationMessages.conversationId, h.id));
  }
  await db.delete(conversations).where(eq(conversations.channelAccountId, id));
  await db
    .delete(channelAccounts)
    .where(and(eq(channelAccounts.id, id), eq(channelAccounts.projectId, tk.projectId)));

  return NextResponse.json({ ok: true });
}
