// Đánh giá đúng / sai một câu trả lời của Hỏi AI — chỉ câu của chính mình (05/11/2026).
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { hoiAiNhatKy } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;
  const body = await req.json().catch(() => null);
  const id = Number(body?.id);
  const danhGia = Number(body?.danhGia);
  if (!Number.isInteger(id) || (danhGia !== 1 && danhGia !== -1)) return jsonError(400, "sai_du_lieu");
  await db
    .update(hoiAiNhatKy)
    .set({ danhGia })
    .where(and(eq(hoiAiNhatKy.id, id), eq(hoiAiNhatKy.userId, user.id)));
  return NextResponse.json({ ok: true });
}
