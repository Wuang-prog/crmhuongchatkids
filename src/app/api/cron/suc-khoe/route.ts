// SỨC KHOẺ HỘP THƯ — cho dịch vụ báo động bên ngoài (UptimeRobot, Better Stack…) gọi.
//
// Trả HTTP 200 khi mọi thứ ổn, 503 khi có page ngừng kéo / cron kẹt / tin Pancake sắp
// mất. Dịch vụ ngoài chỉ cần biết "200 hay không" để nhắn Telegram/email cho chủ — không
// cần đọc thân. Đặt dưới /api/cron/ để dùng chung cửa xác thực CRON_SECRET và được proxy
// miễn đăng nhập.
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { doSucKhoe } from "@/lib/suc-khoe";

function secretMatches(given: string, expected: string): boolean {
  const g = Buffer.from(given);
  const e = Buffer.from(expected);
  return g.length === e.length && timingSafeEqual(g, e);
}

export async function GET(req: NextRequest) {
  // Nhận secret ở header (chuẩn) HOẶC ?key= — vì vài dịch vụ ping miễn phí không cho đặt
  // header tuỳ ý, chỉ cho một URL.
  const expected = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  const key = req.nextUrl.searchParams.get("key") ?? "";
  const hopLe =
    !!expected &&
    (secretMatches(auth, `Bearer ${expected}`) || secretMatches(key, expected));
  if (!hopLe) return jsonError(401, "unauthorized");

  const kq = await doSucKhoe();
  return NextResponse.json(kq, { status: kq.ok ? 200 : 503 });
}
