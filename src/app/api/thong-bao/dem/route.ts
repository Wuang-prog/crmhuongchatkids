// SỐ HỘI THOẠI ĐANG CHỜ MÌNH TRẢ LỜI — cho số đỏ trên biểu tượng app (lib/thong-bao/quet.ts).
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api";
import { demChoTraLoi } from "@/lib/thong-bao/quet";
import { xemHopThu } from "@/lib/pham-vi-don";

export async function GET() {
  const { user, error } = await requireApiUser();
  if (error) return error;
  if (!(await xemHopThu(user))) return NextResponse.json({ ok: true, so: 0 });
  const so = (await demChoTraLoi([user.id])).get(user.id) ?? 0;
  return NextResponse.json({ ok: true, so });
}
