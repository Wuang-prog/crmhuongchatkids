// Cron job: tự động import đơn Nhanh trạng thái thành công → hàng chờ chia resale.
// Vercel Cron gọi mỗi ngày 1 lần. Bảo vệ bằng CRON_SECRET.
import { timingSafeEqual } from "node:crypto";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { banPurchaseDonNhanhConThieu } from "@/lib/capi-inbox";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { eq } from "drizzle-orm";
import { nhanhSettings, projects } from "@/db/schema";
import { jsonError } from "@/lib/api";
import { cacJobDungNhanh, laChuCuaHang } from "@/lib/nhanh-cred";
import { dongBoDonSan } from "@/lib/don-san";
import { importNhanhSuccessOrders } from "@/lib/nhanh-import-success";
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

  // 21/08/2026 — DUYỆT MỌI JOB CÓ CẤU HÌNH NHANH, không còn khoá cứng một job.
  //
  // Trước đây câu này là `.where(eq(projects.slug, NHANH_IMPORT_PROJECT_SLUG))`, tức
  // CHỈ job "hcmab" nhận được đơn giao thành công. Job thứ 3 trở đi vì thế không có
  // `delivered_at`, không có hàng chờ chăm sóc sau bán, và toàn bộ vòng tái mua chết.
  // Đây là cái chặn thật sự của việc mở lên 50-100 job.
  //
  // Job nào chưa cắm tài khoản Nhanh thì `cacJobDungNhanh` không trả về — bỏ qua im
  // lặng, không làm hỏng vòng lặp của job khác.
  const dsJob = await cacJobDungNhanh();
  if (dsJob.length === 0) {
    return NextResponse.json({
      ok: true,
      skipped: "khong_job_nao_cau_hinh_nhanh",
    });
  }
  const tenJob = new Map(
    (
      await db.select({ id: projects.id, name: projects.name }).from(projects)
    ).map((p) => [p.id, p.name]),
  );
  /**
   * XOAY VÒNG THEO JOB LÂU NHẤT CHƯA IMPORT (08/09/2026 — chuẩn bị cho 100 job).
   *
   * Mỗi job quét tới 30 ngày đơn Nhanh, chạy tuần tự qua 100 job là quá giờ chắc
   * chắn — và job cuối danh sách sẽ KHÔNG BAO GIỜ tới lượt mà chẳng có lỗi nào báo.
   * Sắp theo `last_import_at` (job chưa chạy lần nào lên đầu) rồi cắt `?so=` job mỗi
   * lượt, đổi cron sang chạy dày hơn: mọi job vẫn đến lượt, chỉ là lệch giờ nhau.
   */
  const soJobMoiLuot = Math.min(
    50,
    Math.max(1, Number(req.nextUrl.searchParams.get("so") ?? 5) || 5),
  );
  const mocImport = new Map(
    (
      await db
        .select({
          projectId: nhanhSettings.projectId,
          lastImportAt: nhanhSettings.lastImportAt,
        })
        .from(nhanhSettings)
    ).map((r) => [r.projectId, r.lastImportAt?.getTime() ?? 0]),
  );
  const allProjects = dsJob
    .map((j) => ({
      id: j.projectId,
      name: tenJob.get(j.projectId) ?? `job#${j.projectId}`,
      moc: mocImport.get(j.projectId) ?? 0,
    }))
    .sort((a, b) => a.moc - b.moc)
    .slice(0, soJobMoiLuot);

  const results: Array<{
    projectId: number;
    projectName: string;
    ok: boolean;
    scanned: number;
    successOrders: number;
    skippedNoPhone?: number;
    skippedNotSuccess?: number;
    leadsCreated: number;
    leadsLinked: number;
    leadsUpgraded?: number;
    ordersInserted: number;
    ordersUpdated: number;
    partial: boolean;
    nextFrom?: string;
    rangeFrom?: string;
    rangeTo?: string;
    error?: string;
  }> = [];

  // Mặc định (Vercel Cron gọi hằng ngày): quét 30 ngày gần nhất, idempotent.
  // ?from=YYYY-MM-DD&windows=1..6 để nạp lại lịch sử theo mẻ — vẫn phải có CRON_SECRET.
  const sp = req.nextUrl.searchParams;
  const fromParam = sp.get("from");
  const winParam = Number(sp.get("windows"));
  const hopLeNgay =
    fromParam && /^\d{4}-\d{2}-\d{2}$/.test(fromParam) ? fromParam : null;
  const soCuaSo = winParam >= 1 && winParam <= 6 ? Math.floor(winParam) : 3;

  for (const p of allProjects) {
    try {
      const toDate = vnDateStr(new Date());
      const fromDate = hopLeNgay ?? addDaysStr(toDate, -30);
      const result = await importNhanhSuccessOrders(p.id, {
        fromDate,
        toDate,
        maxWindows: soCuaSo, // 1 cửa sổ = 10 ngày
      });
      // Ghi mốc NGAY sau khi job này xong, để lượt sau nhường chỗ cho job khác.
      await db
        .update(nhanhSettings)
        .set({ lastImportAt: new Date() })
        .where(eq(nhanhSettings.projectId, p.id));
      results.push({
        projectId: p.id,
        projectName: p.name,
        ok: result.ok,
        scanned: result.scanned,
        successOrders: result.successOrders,
        skippedNoPhone: result.skippedNoPhone,
        skippedNotSuccess: result.skippedNotSuccess,
        leadsCreated: result.leadsCreated,
        leadsLinked: result.leadsLinked,
        leadsUpgraded: result.leadsUpgraded,
        ordersInserted: result.ordersInserted,
        ordersUpdated: result.ordersUpdated,
        partial: result.partial,
        nextFrom: result.nextFrom,
        rangeFrom: result.rangeFrom,
        rangeTo: result.rangeTo,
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

  // ĐƠN SÀN (Shopee, 05/10/2026 — lib/don-san.ts): quét lại 30 ngày để cập nhật trạng thái
  // giao / huỷ / hoàn (cron 10 phút chỉ thấy đơn 3 ngày gần nhất).
  const donSan: Array<{ projectId: number; quet?: number; san?: number; loi?: string }> = [];
  for (const j of dsJob) {
    if (!laChuCuaHang(j.slug, j.cauHinh)) continue;
    try {
      donSan.push({ projectId: j.projectId, ...(await dongBoDonSan(j.projectId, j.cauHinh, 30)) });
    } catch (e) {
      console.error(`[cron import-nhanh] đơn sàn job ${j.projectId} lỗi:`, e);
      donSan.push({ projectId: j.projectId, loi: e instanceof Error ? e.message : String(e) });
    }
  }

  await ghiNhipCron("import-nhanh-success", true);
  // Đơn vừa import xong → Purchase có value lên Meta ngay (còn trong cửa sổ 7 ngày).
  const capiDonNhanh = await banPurchaseDonNhanhConThieu(80).catch((e) => ({
    quet: 0,
    gui: 0,
    boQua: 0,
    loi: e instanceof Error ? e.message : String(e),
  }));
  return NextResponse.json({
    capiDonNhanh,
    donSan,
    ok: true,
    ts: new Date().toISOString(),
    projects: results,
  });
}
