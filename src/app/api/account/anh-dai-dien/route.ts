// ĐỔI / GỠ ẢNH ĐẠI DIỆN CỦA CHÍNH MÌNH (18/11/2026 — chủ: "Phần hồ sơ cá nhân có thể thay đổi ảnh đại diện").
// Trình duyệt đã cắt vuông + thu nhỏ thành JPEG ~256px; máy chủ chỉ kiểm loại + cỡ rồi lưu. Ai cũng chỉ đổi được ảnh của mình.
import { eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { loaiAnhTuByte } from "@/lib/ai/hoi-ai-thuan";
import { ANH_NV_BYTE_TOI_DA, linkAnhNv } from "@/lib/anh-dai-dien-nv";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;
  if (req.headers.get("content-type") !== "image/jpeg") return jsonError(400, "anh_loi", "Ảnh không hợp lệ.");
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length || buf.length > ANH_NV_BYTE_TOI_DA) return jsonError(400, "anh_loi", "Ảnh quá lớn, hãy thử ảnh khác.");
  if (loaiAnhTuByte(buf) !== "image/jpeg") return jsonError(400, "anh_loi", "Ảnh không hợp lệ.");
  const luc = new Date();
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      insert into anh_dai_dien_nv (user_id, du_lieu, luc) values (${user.id}, ${buf.toString("base64")}, ${luc})
      on conflict (user_id) do update set du_lieu = excluded.du_lieu, luc = excluded.luc`);
    await tx.update(users).set({ anhDaiDienLuc: luc }).where(eq(users.id, user.id));
  });
  return NextResponse.json({ ok: true, url: linkAnhNv(user.id, luc) });
}

export async function DELETE() {
  const { user, error } = await requireApiUser();
  if (error) return error;
  await db.transaction(async (tx) => {
    await tx.execute(sql`delete from anh_dai_dien_nv where user_id = ${user.id}`);
    await tx.update(users).set({ anhDaiDienLuc: null }).where(eq(users.id, user.id));
  });
  return NextResponse.json({ ok: true });
}
