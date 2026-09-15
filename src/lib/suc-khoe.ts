import "server-only";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { channelAccounts, conversations } from "@/db/schema";
import { docNhipCron } from "@/lib/cron-heartbeat";
import { pancakeTinhTrang } from "@/lib/pancake";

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
  pageTre: {
    id: number;
    ten: string;
    nhaCungCap: string;
    phutChuaKeo: number | null;
  }[];
  /** Hội thoại Pancake CRM chưa kéo đủ tin (đang nạp dần, không phải lỗi). */
  pancakeConThieuTin: number;
  /** Pancake đang lỗi/hạn chế phía họ — CRM tự lùi và thử lại. */
  pancake: {
    biHan: boolean;
    lyDo: string | null;
    tuLuc: string | null;
    thuLaiSauGiay: number;
  };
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
  // Cron Pancake riêng (15/09) chạy mỗi 2 phút.
  const keoPk = nhip.get("keo-pancake");
  if (keoPk?.ranAt && now - keoPk.ranAt.getTime() > CRON_TRE_PHUT * 60_000) {
    loi.push(`cron keo-pancake chưa chạy ${CRON_TRE_PHUT} phút`);
  }
  const pk = pancakeTinhTrang();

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
    // Page Pancake trễ TRONG LÚC Pancake đang lỗi phía họ → nói đúng nguyên nhân, không
    // đổ lên khoá page.
    if (p.nhaCungCap === "pancake" && pk.biHan) {
      loi.push(
        `page "${p.ten}" ${p.phutChuaKeo ?? "?"} phút chưa kéo — Pancake đang lỗi/hạn chế phía họ (${pk.lyDo ?? "?"}), CRM tự thử lại sau ${Math.ceil(pk.thuLaiSau / 1000)}s`,
      );
    } else {
      loi.push(
        `page "${p.ten}" ${p.phutChuaKeo == null ? "chưa kéo lần nào" : `${p.phutChuaKeo} phút chưa kéo`}`,
      );
    }
  }

  // Đo thật 15/09: Pancake KHÔNG xoá tin sau 7 ngày (vẫn trả tin 16 ngày). Con số này
  // giờ là TIẾN ĐỘ nạp lịch sử, không phải báo động.
  const [{ n: conThieu }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(conversations)
    .innerJoin(
      channelAccounts,
      eq(channelAccounts.id, conversations.channelAccountId),
    )
    .where(
      and(
        eq(channelAccounts.active, true),
        eq(channelAccounts.nhaCungCap, "pancake"),
        sql`(${conversations.tinDongBoLuc} is null or ${conversations.tinCuoiAt} > ${conversations.tinDongBoLuc})`,
      ),
    );

  return {
    ok: loi.length === 0,
    luc: new Date(now).toISOString(),
    cron: {
      ranAt: keo?.ranAt?.toISOString() ?? null,
      ok: keo?.ok ?? false,
      treQuaLau: cronTre,
    },
    pageTre,
    pancakeConThieuTin: Number(conThieu),
    pancake: {
      biHan: pk.biHan,
      lyDo: pk.lyDo,
      tuLuc: pk.tuLuc?.toISOString() ?? null,
      thuLaiSauGiay: Math.ceil(pk.thuLaiSau / 1000),
    },
    loi,
  };
}
