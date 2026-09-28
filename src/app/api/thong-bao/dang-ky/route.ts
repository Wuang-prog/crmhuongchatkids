// ĐĂNG KÝ / HUỶ THIẾT BỊ NHẬN THÔNG BÁO ĐẨY (28/09/2026) — mỗi máy một dòng push_dang_ky.
import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { pushDangKy } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";

type Body = {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
  thietBi?: unknown;
};

const laChuoi = (x: unknown, max: number): x is string =>
  typeof x === "string" && x.length > 0 && x.length <= max;

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;
  const b = (await req.json().catch(() => null)) as Body | null;
  if (
    !b ||
    !laChuoi(b.endpoint, 1000) ||
    !/^https:\/\//.test(b.endpoint) ||
    !laChuoi(b.keys?.p256dh, 200) ||
    !laChuoi(b.keys?.auth, 100)
  )
    return jsonError(400, "thieu_du_lieu");
  const thietBi = typeof b.thietBi === "string" ? b.thietBi.slice(0, 120) : null;
  // Cùng một máy đăng ký lại (hoặc đổi người đăng nhập) → cập nhật chủ + khoá.
  await db
    .insert(pushDangKy)
    .values({
      userId: user.id,
      endpoint: b.endpoint,
      p256dh: b.keys!.p256dh as string,
      auth: b.keys!.auth as string,
      thietBi,
    })
    .onConflictDoUpdate({
      target: pushDangKy.endpoint,
      set: {
        userId: user.id,
        p256dh: b.keys!.p256dh as string,
        auth: b.keys!.auth as string,
        thietBi,
        loiLienTiep: 0,
      },
    });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;
  const b = (await req.json().catch(() => null)) as Body | null;
  if (!b || !laChuoi(b.endpoint, 1000)) return jsonError(400, "thieu_du_lieu");
  await db
    .delete(pushDangKy)
    .where(sql`${pushDangKy.endpoint} = ${b.endpoint} and ${pushDangKy.userId} = ${user.id}`);
  return NextResponse.json({ ok: true });
}

export async function GET() {
  const { user, error } = await requireApiUser();
  if (error) return error;
  const ds = await db
    .select({ id: pushDangKy.id })
    .from(pushDangKy)
    .where(eq(pushDangKy.userId, user.id));
  return NextResponse.json({ ok: true, soMay: ds.length });
}
