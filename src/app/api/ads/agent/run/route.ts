import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { runAgent } from "@/lib/ads-agent";

// Endpoint Vercel Cron gọi (schedule ở vercel.json). Bảo vệ 2 cách:
//  • Vercel Cron gửi header `Authorization: Bearer <CRON_SECRET>` (nếu env CRON_SECRET set).
//  • Admin đăng nhập bấm "Chạy ngay" (session cookie) — route tự check (proxy đã miễn path này).
// GĐ1 SHADOW: runAgent() chỉ ghi agent_decisions, KHÔNG ghi Meta.
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  const cronOk = Boolean(secret) && auth === `Bearer ${secret}`;
  if (!cronOk) {
    const user = await getCurrentUser().catch(() => null);
    if (user?.role !== "admin") {
      return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
    }
  }
  try {
    const r = await runAgent();
    return NextResponse.json(r);
  } catch (e) {
    console.error("[ads-agent] run error:", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
