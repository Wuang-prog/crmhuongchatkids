import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

/**
 * Chặn toàn bộ route trừ /login và /api/webhook/* (đã loại ở matcher).
 * Chỉ verify chữ ký JWT ở đây (nhẹ, chạy mọi request);
 * check active/role đối chiếu DB nằm ở requireUser() tầng page/action.
 */
export default async function proxy(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySession(token) : null;

  if (!session) {
    if (req.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/login", req.url);
    // Nhớ đích để login xong quay lại (deep-link Zalo). Chỉ path nội bộ.
    const nextPath = req.nextUrl.pathname + req.nextUrl.search;
    if (nextPath && nextPath !== "/") loginUrl.searchParams.set("next", nextPath);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Bảo vệ mọi route TRỪ:
     * - /login
     * - /api/webhook/* (xác thực bằng x-webhook-secret riêng)
     * - /api/nhanh/oauth (callback OAuth Nhanh — Nhanh redirect về, không có session)
     * - /api/ads/agent/* (Vercel Cron gọi — không có session; route tự check CRON_SECRET/admin)
     * - file tĩnh của Next, favicon, manifest, icons
     */
    "/((?!login(?:/|$)|api/webhook/|api/nhanh/oauth|api/ads/agent/|_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|icons/).*)",
  ],
};
