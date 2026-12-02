// THÊM GHI CHÚ nội bộ vào một hội thoại — chỉ nhân viên thấy, không gửi khách.
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversationNotes, conversations } from "@/db/schema";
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
  const noiDung = typeof body?.noiDung === "string" ? body.noiDung.trim() : "";
  if (!Number.isInteger(conversationId) || !noiDung) {
    return jsonError(400, "thieu_du_lieu");
  }

  // Hội thoại Zalo OA → quyền Zalo OA; page → quyền hộp thư (lib/quyen-zalo-oa.ts).
  if (!(await vaoHoiThoai(user, conversationId))) return jsonError(403, "khong_du_quyen");
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return jsonError(404, "khong_thay");
  const vaiTro = await getProjectRole(user, ht.projectId);
  if (!vaiTro) return jsonError(403, "khong_du_quyen");

  await db.insert(conversationNotes).values({
    conversationId,
    userId: user.id,
    noiDung: noiDung.slice(0, 2000),
  });
  return NextResponse.json({ ok: true });
}
