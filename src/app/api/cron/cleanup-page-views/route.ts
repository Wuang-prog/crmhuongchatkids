// Cron dọn bảng `page_views` — giữ 90 ngày gần nhất.
//
// Vì sao phải dọn: lượt xem là bảng ĐẺ NHANH NHẤT hệ thống (mỗi lead có hàng chục lượt
// xem). Báo cáo phễu chỉ đọc theo kỳ (hôm nay → năm nay) và mọi quyết định tối ưu landing
// đều dùng dữ liệu vài tuần gần nhất, nên giữ quá 90 ngày là trả tiền lưu trữ cho dữ liệu
// không ai đọc. Bảo vệ bằng CRON_SECRET giống `/api/cron/import-nhanh-success`.
import { timingSafeEqual } from "node:crypto";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { NextRequest, NextResponse } from "next/server";
import { lt } from "drizzle-orm";
import { db } from "@/db";
import { pageViews } from "@/db/schema";
import { jsonError } from "@/lib/api";

/** Số ngày GIỮ LẠI. Đổi ở đây là đổi cả lịch dọn. */
export const PAGE_VIEW_RETENTION_DAYS = 90;

function secretMatches(given: string, expected: string): boolean {
  const g = Buffer.from(given);
  const e = Buffer.from(expected);
  return g.length === e.length && timingSafeEqual(g, e);
}

// Vercel Cron gọi bằng GET (export POST = cron nhận 405 và không bao giờ chạy).
// Trên VPS self-host thì gọi bằng systemd timer/crontab:
//   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://crm.../api/cron/cleanup-page-views
export async function GET(req: NextRequest) {
  // Route nằm ngoài proxy (không có session) → CRON_SECRET là hàng rào DUY NHẤT.
  // Fail-closed: thiếu env thì chặn hết.
  const auth = req.headers.get("authorization") ?? "";
  const expected = process.env.CRON_SECRET;
  if (!expected || !secretMatches(auth, `Bearer ${expected}`)) {
    return jsonError(401, "unauthorized");
  }

  const cutoff = new Date(
    Date.now() - PAGE_VIEW_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  );
  const deleted = await db
    .delete(pageViews)
    .where(lt(pageViews.createdAt, cutoff))
    .returning({ id: pageViews.id });

  await ghiNhipCron("cleanup-page-views", true);
  return NextResponse.json({
    ok: true,
    ts: new Date().toISOString(),
    retentionDays: PAGE_VIEW_RETENTION_DAYS,
    cutoff: cutoff.toISOString(),
    deleted: deleted.length,
  });
}
