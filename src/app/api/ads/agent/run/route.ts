import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { runAgent } from "@/lib/ads-agent";

// Endpoint đồng hồ gọi (cron-job.org ping mỗi 30'). Bảo vệ 3 cách:
//  • ?key=<CRON_SECRET> ở query (cron-job.org không có session) — cách chính.
//  • header `Authorization: Bearer <CRON_SECRET>` (dự phòng).
//  • Admin đăng nhập bấm "Chạy ngay" (session cookie) — route tự check (proxy đã miễn path này).
// Thiếu/sai key VÀ không phải admin → 401. GĐ1 SHADOW: runAgent() chỉ ghi agent_decisions, KHÔNG ghi Meta.
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const keyParam = req.nextUrl.searchParams.get("key");
  const auth = req.headers.get("authorization");
  const cronOk =
    Boolean(secret) && (keyParam === secret || auth === `Bearer ${secret}`);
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
