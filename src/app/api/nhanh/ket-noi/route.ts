// BẮT ĐẦU KẾT NỐI CỬA HÀNG NHANH RIÊNG CHO MỘT JOB (30/09/2026) — lib/nhanh-ket-noi.ts.
// Chỉ admin. Job đang nối ghi vào cookie có ký (Nhanh không trả lại `state`).
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { requireApiUser } from "@/lib/api";
import { taoState } from "@/lib/fb-oauth";
import { COOKIE_KET_NOI, linkDangNhapNhanh } from "@/lib/nhanh-ket-noi";

const GOC = (process.env.APP_URL || "https://crm.huongchatkids.com").replace(/\/$/, "");

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin");
  if (error) return error;
  const projectId = Number(req.nextUrl.searchParams.get("project"));
  const p = Number.isInteger(projectId)
    ? await db.query.projects.findFirst({ where: eq(projects.id, projectId) })
    : null;
  if (!p) return NextResponse.redirect(`${GOC}/projects?nhanh_loi=${encodeURIComponent("Job không tồn tại.")}`);

  const link = await linkDangNhapNhanh(GOC, projectId);
  if (!link) {
    return NextResponse.redirect(
      `${GOC}/projects?nhanh_loi=${encodeURIComponent("Job chưa có app Nhanh dùng được — khai App ID + Secret key của app trước.")}`,
    );
  }
  const res = NextResponse.redirect(link);
  res.cookies.set(COOKIE_KET_NOI, taoState(projectId, user.id), {
    httpOnly: true,
    secure: GOC.startsWith("https"),
    sameSite: "lax",
    path: "/api/nhanh/ket-noi",
    maxAge: 60 * 60,
  });
  return res;
}
