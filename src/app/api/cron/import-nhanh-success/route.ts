// Cron job: tự động import đơn Nhanh trạng thái thành công → hàng chờ chia resale.
// Vercel Cron gọi mỗi ngày 1 lần. Bảo vệ bằng CRON_SECRET.
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { jsonError } from "@/lib/api";
import { isNhanhMock } from "@/lib/nhanh";
import {
  importNhanhSuccessOrders,
  NHANH_IMPORT_PROJECT_SLUG,
} from "@/lib/nhanh-import-success";
import { addDaysStr, vnDateStr } from "@/lib/nhanh-sync-utils";

export const maxDuration = 120; // cron có thể chạy lâu hơn, quét nhiều project

// Vercel Cron gọi bằng **GET** (docs: "Vercel makes an HTTP GET request"), không phải POST.
// Export POST ở đây = cron nhận 405 và không bao giờ chạy.
/**
 * So khớp timing-safe theo độ dài BYTE — cùng cách route webhook Nhanh đang dùng
 * (Buffer, không phải String.length, tránh RangeError với ký tự đa byte).
 */
function secretMatches(given: string, expected: string): boolean {
  const g = Buffer.from(given);
  const e = Buffer.from(expected);
  return g.length === e.length && timingSafeEqual(g, e);
}

export async function GET(req: NextRequest) {
  // Route này nằm ngoài proxy (không có session) → CRON_SECRET là hàng rào DUY NHẤT.
  // Fail-closed: thiếu env thì chặn hết, không mở cửa.
  const auth = req.headers.get("authorization") ?? "";
  const expected = process.env.CRON_SECRET;
  if (!expected || !secretMatches(auth, `Bearer ${expected}`)) {
    return jsonError(401, "unauthorized");
  }

  if (isNhanhMock()) {
    return NextResponse.json({ ok: true, skipped: "nhanh_not_configured" });
  }

  // CHỈ job được chỉ định nhận đơn Nhanh — xem NHANH_IMPORT_PROJECT_SLUG.
  const allProjects = await db
    .select({ id: projects.id, name: projects.name })
    .from(projects)
    .where(eq(projects.slug, NHANH_IMPORT_PROJECT_SLUG));

  if (allProjects.length === 0) {
    return NextResponse.json({
      ok: false,
      skipped: "project_not_found",
      slug: NHANH_IMPORT_PROJECT_SLUG,
    });
  }

  const results: Array<{
    projectId: number;
    projectName: string;
    ok: boolean;
    scanned: number;
    successOrders: number;
    leadsCreated: number;
    leadsLinked: number;
    ordersInserted: number;
    ordersUpdated: number;
    partial: boolean;
    error?: string;
  }> = [];

  for (const p of allProjects) {
    try {
      // Quét 30 ngày gần nhất mỗi lần cron (idempotent)
      const toDate = vnDateStr(new Date());
      const fromDate = addDaysStr(toDate, -30);
      const result = await importNhanhSuccessOrders(p.id, {
        fromDate,
        toDate,
        maxWindows: 3, // 30 ngày = 3 cửa sổ 10 ngày
      });
      results.push({
        projectId: p.id,
        projectName: p.name,
        ok: result.ok,
        scanned: result.scanned,
        successOrders: result.successOrders,
        leadsCreated: result.leadsCreated,
        leadsLinked: result.leadsLinked,
        ordersInserted: result.ordersInserted,
        ordersUpdated: result.ordersUpdated,
        partial: result.partial,
      });
    } catch (e) {
      console.error(`[cron import-nhanh] project ${p.id} ${p.name} lỗi:`, e);
      results.push({
        projectId: p.id,
        projectName: p.name,
        ok: false,
        scanned: 0,
        successOrders: 0,
        leadsCreated: 0,
        leadsLinked: 0,
        ordersInserted: 0,
        ordersUpdated: 0,
        partial: false,
        error: String(e),
      });
    }
  }

  return NextResponse.json({
    ok: true,
    ts: new Date().toISOString(),
    projects: results,
  });
}