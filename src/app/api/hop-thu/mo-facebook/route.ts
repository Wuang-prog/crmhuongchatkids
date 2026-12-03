// MỞ HỘI THOẠI TRÊN FACEBOOK — vào đúng khách (03/12/2026, xem lib/mo-facebook.ts).
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { vaoHoiThoai, vaoHopThuNaoDo } from "@/lib/quyen-zalo-oa";
import { getProjectRole } from "@/lib/scope";
import { linkMoFacebook } from "@/lib/mo-facebook";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "resale", "cskh", "sale_page", "marketing", "sale");
  if (error) return error;
  if (!(await vaoHopThuNaoDo(user))) return jsonError(403, "khong_du_quyen");
  const conversationId = Number(req.nextUrl.searchParams.get("c"));
  if (!Number.isInteger(conversationId) || conversationId <= 0) return jsonError(400, "thieu_id");
  if (!(await vaoHoiThoai(user, conversationId))) return jsonError(403, "khong_du_quyen");
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
    columns: { projectId: true },
  });
  if (!ht) return jsonError(404, "khong_thay");
  if (!(await getProjectRole(user, ht.projectId))) return jsonError(403, "khong_du_quyen");

  const kq = await linkMoFacebook(conversationId);
  if (!kq) return jsonError(404, "khong_phai_facebook");
  const res = NextResponse.redirect(kq.url, 302);
  res.headers.set("x-mo-facebook", kq.cach);
  res.headers.set("cache-control", "no-store");
  return res;
}
