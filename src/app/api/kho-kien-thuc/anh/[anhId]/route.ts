// ẢNH KHO KIẾN THỨC (09/11/2026): xem ảnh (thẻ SIMI, trang Kho kiến thức) và xoá ảnh.
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { khoKienThucAnh } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { cauHinhHoiAi, duocHoiAi } from "@/lib/ai/hoi-ai";
import { getProjectRole } from "@/lib/scope";

type Ctx = { params: Promise<{ anhId: string }> };

const docId = async (ctx: Ctx) => {
  const n = Number((await ctx.params).anhId);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export async function GET(_req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireApiUser();
  if (error) return error;
  const id = await docId(ctx);
  if (!id) return jsonError(400, "id_sai");
  const anh = await db.query.khoKienThucAnh.findFirst({ where: eq(khoKienThucAnh.id, id), columns: { duLieu: true, projectId: true } });
  if (!anh) return jsonError(404, "khong_thay");
  // Người được mở SIMI có thể là văn phòng, không có vai trò trong job.
  if (!(await getProjectRole(user, anh.projectId)) && !duocHoiAi(user, (await cauHinhHoiAi()).nguoi)) return jsonError(403, "khong_du_quyen");
  return new NextResponse(new Uint8Array(Buffer.from(anh.duLieu, "base64")), {
    headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=604800, immutable" },
  });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireApiUser();
  if (error) return error;
  const id = await docId(ctx);
  if (!id) return jsonError(400, "id_sai");
  const anh = await db.query.khoKienThucAnh.findFirst({ where: eq(khoKienThucAnh.id, id), columns: { projectId: true } });
  if (!anh) return NextResponse.json({ ok: true });
  const vt = await getProjectRole(user, anh.projectId);
  if (vt !== "admin" && vt !== "ql" && vt !== "project_admin") return jsonError(403, "khong_du_quyen", "Chỉ admin / quản lý job được xoá ảnh.");
  await db.delete(khoKienThucAnh).where(eq(khoKienThucAnh.id, id));
  return NextResponse.json({ ok: true });
}
