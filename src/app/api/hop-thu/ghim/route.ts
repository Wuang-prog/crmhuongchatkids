// GHIM / BỎ GHIM một tin nhắn trong hội thoại (28/09/2026). Ghim chỉ ở CRM — xem 0049.
import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { conversationMessages, conversations } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { getProjectRole } from "@/lib/scope";

/** Trần số tin ghim mỗi hội thoại — dải ghim phải gọn, không thành bản sao khung chat. */
const GHIM_TOI_DA = 5;

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "sale", "resale", "cskh");
  if (error) return error;

  const body = await req.json().catch(() => null);
  const messageId = Number(body?.messageId);
  if (!Number.isInteger(messageId)) return jsonError(400, "thieu_id");
  const ghim = body?.ghim === true;

  const [tin] = await db
    .select({
      id: conversationMessages.id,
      conversationId: conversationMessages.conversationId,
      projectId: conversations.projectId,
    })
    .from(conversationMessages)
    .innerJoin(conversations, eq(conversations.id, conversationMessages.conversationId))
    .where(eq(conversationMessages.id, messageId));
  if (!tin) return jsonError(404, "khong_thay");
  if (!(await getProjectRole(user, tin.projectId))) return jsonError(403, "khong_du_quyen");

  if (ghim) {
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(conversationMessages)
      .where(
        and(
          eq(conversationMessages.conversationId, tin.conversationId),
          isNotNull(conversationMessages.ghimLuc),
        ),
      );
    if (n >= GHIM_TOI_DA) return jsonError(409, "qua_so_ghim");
  }

  await db
    .update(conversationMessages)
    .set(ghim ? { ghimLuc: new Date(), ghimBoi: user.id } : { ghimLuc: null, ghimBoi: null })
    .where(eq(conversationMessages.id, messageId));
  return NextResponse.json({ ok: true });
}
