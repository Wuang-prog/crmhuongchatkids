// ẢNH ĐẠI DIỆN NHÂN VIÊN (18/11/2026, migration 0118): mọi tài khoản đăng nhập xem được ảnh đồng nghiệp (như tên).
// Link có ?v=<mốc đổi ảnh> nên cho trình duyệt nhớ 1 năm.
import { sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { jsonError, requireApiUser } from "@/lib/api";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireApiUser();
  if (error) return error;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return jsonError(400, "id_sai");
  const r = await db.execute<{ du_lieu: string }>(sql`select du_lieu from anh_dai_dien_nv where user_id = ${id}`);
  const anh = r.rows[0];
  if (!anh) return jsonError(404, "khong_thay");
  return new NextResponse(new Uint8Array(Buffer.from(anh.du_lieu, "base64")), {
    headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable" },
  });
}
