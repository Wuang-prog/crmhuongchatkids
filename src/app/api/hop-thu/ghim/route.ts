// GHIM / BỎ GHIM HỘI THOẠI cho NGƯỜI ĐANG DÙNG (28/09/2026) — xem drizzle/0050.
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations, hoiThoaiGhim } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { vaoHoiThoai, vaoHopThuNaoDo } from "@/lib/quyen-zalo-oa";
import { getProjectRole } from "@/lib/scope";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "resale", "cskh", "sale_page", "marketing", "sale");
  if (error) return error;
  // Đội TLsale (Telesale + resale không khai nguồn CSKH) không vào hộp thư page (28/09/2026).
  if (!(await vaoHopThuNaoDo(user))) return jsonError(403, "khong_du_quyen");

  const body = await req.json().catch(() => null);
  const conversationId = Number(body?.conversationId);
  if (!Number.isInteger(conversationId)) return jsonError(400, "thieu_id");

  // Hội thoại Zalo OA → quyền Zalo OA; page → quyền hộp thư (lib/quyen-zalo-oa.ts).
  if (!(await vaoHoiThoai(user, conversationId))) return jsonError(403, "khong_du_quyen");
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return jsonError(404, "khong_thay");
  if (!(await getProjectRole(user, ht.projectId))) return jsonError(403, "khong_du_quyen");

  if (body?.ghim === true) {
    await db
      .insert(hoiThoaiGhim)
      .values({ userId: user.id, conversationId })
      .onConflictDoNothing();
  } else {
    await db
      .delete(hoiThoaiGhim)
      .where(
        and(eq(hoiThoaiGhim.userId, user.id), eq(hoiThoaiGhim.conversationId, conversationId)),
      );
  }
  return NextResponse.json({ ok: true });
}
