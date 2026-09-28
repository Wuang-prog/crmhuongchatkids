// ẢNH GẦN ĐÂY shop đã gửi (28/09/2026) — thư viện chọn nhanh ở ô soạn tin. lib/anh-gan-day.ts
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { getProjectRole } from "@/lib/scope";
import { layAnhGanDay } from "@/lib/anh-gan-day";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "sale", "resale", "cskh");
  if (error) return error;
  const conversationId = Number(req.nextUrl.searchParams.get("conversationId"));
  if (!Number.isInteger(conversationId)) return jsonError(400, "thieu_id");
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
    columns: { projectId: true },
  });
  if (!ht) return jsonError(404, "khong_thay");
  if (!(await getProjectRole(user, ht.projectId))) return jsonError(403, "khong_du_quyen");
  return NextResponse.json({ ok: true, anh: await layAnhGanDay(ht.projectId) });
}
