import "server-only";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { channelAccounts, conversations } from "@/db/schema";
import { docNhipCron } from "@/lib/cron-heartbeat";

// ════════════════════════════════════════════════════════════════════════════
// SỨC KHOẺ HỘP THƯ — trả lời một câu: "có page nào đang lặng lẽ chết không?"
//
// Vì sao cần (14/09/2026): mục tiêu 100 job. Một page ngừng kéo tin (token hỏng, Pancake
// gỡ quyền, cron kẹt) thì KHÔNG có lỗi nào nổi lên — chỉ là hộp thư của job đó ngừng
// cập nhật, và người ta phát hiện sau vài ngày khi khách phàn nàn. Với Pancake còn tệ hơn:
// quá 7 ngày là tin mất hẳn, không kéo lại được.
//
// Ba phép đo, mỗi phép có ngưỡng rõ:
//   • Cron kéo tin có chạy trong 5 phút gần nhất không (cron đặt mỗi phút).
//   • Page nào quá 15 phút chưa kéo được (bình thường ≤ 1–2 phút).
//   • Hội thoại Pancake còn thiếu tin mà chỉ còn < 1 ngày trước hạn xoá 7 ngày.
// ════════════════════════════════════════════════════════════════════════════

export type SucKhoe = {
  ok: boolean;
  luc: string;
  cron: { ranAt: string | null; ok: boolean; treQuaLau: boolean };
  pageTre: { id: number; ten: string; nhaCungCap: string; phutChuaKeo: number | null }[];
  pancakeSapMatTin: number;
  loi: string[];
};

const CRON_TRE_PHUT = 5;
const PAGE_TRE_PHUT = 15;

export async function doSucKhoe(): Promise<SucKhoe> {
  const now = Date.now();
  const loi: string[] = [];

  const nhip = await docNhipCron();
  const keo = nhip.get("keo-hoi-thoai");
  const cronTre =
    !keo?.ranAt || now - keo.ranAt.getTime() > CRON_TRE_PHUT * 60_000;
  if (cronTre) loi.push(`cron keo-hoi-thoai chưa chạy ${CRON_TRE_PHUT} phút`);
  if (keo && !keo.ok) loi.push("cron keo-hoi-thoai báo lỗi lần chạy cuối");

  const moc = new Date(now - PAGE_TRE_PHUT * 60_000);
  const pages = await db
    .select({
      id: channelAccounts.id,
      ten: channelAccounts.ten,
      nhaCungCap: channelAccounts.nhaCungCap,
      syncedAt: channelAccounts.syncedAt,
    })
    .from(channelAccounts)
    .where(
      and(
        eq(channelAccounts.active, true),
        or(isNull(channelAccounts.syncedAt), lt(channelAccounts.syncedAt, moc)),
      ),
    );
  const pageTre = pages.map((p) => ({
    id: p.id,
    ten: p.ten,
    nhaCungCap: p.nhaCungCap,
    phutChuaKeo: p.syncedAt
      ? Math.round((now - p.syncedAt.getTime()) / 60_000)
      : null,
  }));
  for (const p of pageTre) {
    loi.push(
      `page "${p.ten}" ${p.phutChuaKeo == null ? "chưa kéo lần nào" : `${p.phutChuaKeo} phút chưa kéo`}`,
    );
  }

  // Pancake xoá tin sau 7 ngày. Hội thoại có hoạt động 6–7 ngày trước mà CRM chưa đồng bộ
  // đủ tin = sắp mất vĩnh viễn.
  const [{ n: sapMat }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(conversations)
    .innerJoin(channelAccounts, eq(channelAccounts.id, conversations.channelAccountId))
    .where(
      and(
        eq(channelAccounts.active, true),
        eq(channelAccounts.nhaCungCap, "pancake"),
        sql`${conversations.tinCuoiAt} between now() - interval '7 days' and now() - interval '6 days'`,
        sql`(${conversations.tinDongBoLuc} is null or ${conversations.tinCuoiAt} > ${conversations.tinDongBoLuc})`,
      ),
    );
  if (sapMat > 0) loi.push(`${sapMat} hội thoại Pancake sắp mất tin (còn < 1 ngày)`);

  return {
    ok: loi.length === 0,
    luc: new Date(now).toISOString(),
    cron: {
      ranAt: keo?.ranAt?.toISOString() ?? null,
      ok: keo?.ok ?? false,
      treQuaLau: cronTre,
    },
    pageTre,
    pancakeSapMatTin: Number(sapMat),
    loi,
  };
}
