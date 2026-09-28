// CRON: quét & gửi thông báo đẩy (mỗi phút) — lib/thong-bao/quet.ts.
import { NextRequest, NextResponse } from "next/server";
import { quetThongBao } from "@/lib/thong-bao/quet";

export const maxDuration = 55;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const ketQua = await quetThongBao();
  return NextResponse.json({ ok: true, ketQua });
}
