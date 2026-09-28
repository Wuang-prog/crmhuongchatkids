// CRON: đẩy các đợt phân tích AI đang dở thêm một bước (mỗi 5 phút) — lib/ai/phan-tich.ts.
import { NextRequest, NextResponse } from "next/server";
import { dayCacDotPhanTich } from "@/lib/ai/phan-tich";

export const maxDuration = 1200;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const ketQua = await dayCacDotPhanTich();
  return NextResponse.json({ ok: true, ketQua });
}
