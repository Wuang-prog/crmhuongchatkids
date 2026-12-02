import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { trangGocXacThucZalo } from "@/lib/xac-thuc-zalo";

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
    // Trang gốc cho người chưa đăng nhập: trả 200 kèm thẻ xác thực tên miền Zalo (lib/xac-thuc-zalo.ts).
    if (req.nextUrl.pathname === "/" && (req.method === "GET" || req.method === "HEAD")) {
      return new NextResponse(trangGocXacThucZalo(), { headers: { "content-type": "text/html; charset=utf-8" } });
    }
    const loginUrl = new URL("/login", req.url);
    // Nhớ đích để login xong quay lại (deep-link Zalo). Chỉ path nội bộ.
    const nextPath = req.nextUrl.pathname + req.nextUrl.search;
    if (nextPath && nextPath !== "/") loginUrl.searchParams.set("next", nextPath);
    return NextResponse.redirect(loginUrl);
  }

  // Đường dẫn THẬT cho requireUser/requireApiUser chặn vai trò văn phòng (lib/vai-tro.ts).
  // Ghi đè mọi giá trị trình duyệt tự gửi.
  const h = new Headers(req.headers);
  h.set("x-duong-dan", req.nextUrl.pathname);
  return NextResponse.next({ request: { headers: h } });
}

export const config = {
  matcher: [
    /*
     * Bảo vệ mọi route TRỪ:
     * - /login
     * - /privacy, /data-deletion (Meta tự tải về kiểm khi duyệt app — phải công khai,
     *   trả 200; nếu chặn về /login thì Meta báo "URL không hợp lệ")
     * - /api/webhook/* (xác thực bằng x-webhook-secret riêng)
     * - file tĩnh của Next, favicon, manifest, icons, brand assets dùng ở login
     * (đã gỡ miễn trừ /api/ads/agent/* — route agent đã xóa 23/07/2026)
     * (đã gỡ miễn trừ /api/nhanh/oauth — route công cụ debug 1 lần, XÓA 23/07/2026:
     *  công khai + dùng NHANH_SECRET_KEY gọi Nhanh mà không cần đăng nhập. Token v3
     *  đã lấy xong và nằm ở env, không cần đổi lại.)
     * - /api/cron/* (Vercel Cron — xác thực bằng CRON_SECRET, KHÔNG cần session)
     * - /sw.js (service worker thông báo đẩy, 28/09/2026 — trình duyệt tự tải lại để cập
     *   nhật, không phải lúc nào cũng kèm cookie; bị đá về /login là máy mất thông báo)
     */
    "/((?!login(?:/|$)|cai-app(?:/|$)|privacy(?:/|$)|terms(?:/|$)|data-deletion(?:/|$)|api/webhook/|api/cron/|_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|sw\\.js$|icons/|brand/).*)",
  ],
};
