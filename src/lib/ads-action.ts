import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit, projectAdConfigs } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";

// ════════════════════════════════════════════════════════════════════════════
// GHI META (bật/tắt/scale ad CÓ SẴN) — LÕI DÙNG CHUNG cho route admin tay lẫn AGENT GĐ2.
// Đường ghi tiền → 5 LỚP GUARD:
//  (1) auth/membership — CALLER lo TRƯỚC (route: session admin/ql; agent: cron-secret +
//      chỉ chạy project enabled, chỉ đề xuất ad prefix HCMAB/KBHC). KHÔNG ở hàm này.
//  (2) token PHẢI có ads_management (re-check /me/permissions — fail-safe kể cả UI mở nút).
//  (3) ad PHẢI thuộc campaign prefix HCMAB/KBHC (fetch campaign, check tên).
//  (4) scale clamp trần +100%/lần (SCALE_CAP).
//  (5) ghi admin_audit MỌI thao tác (actorUserId null = agent → detail.actor='agent').
// TUYỆT ĐỐI KHÔNG tạo campaign/adset/creative. Từng ad 1 (không hàng loạt).
// ════════════════════════════════════════════════════════════════════════════

const GRAPH = "https://graph.facebook.com/v21.0";
export const SHOP_PREFIXES = ["HCMAB", "KBHC"];
const SCALE_CAP = 2.0; // trần cứng: tối đa +100%/lần
const SCALE_FLOOR = 0.1;

type MetaErr = { error?: { message?: string } };
export type AdAction = "pause" | "activate" | "scale";
export type AdActionResult =
  | {
      ok: true;
      action: AdAction;
      before: string | number;
      after: string | number;
      adName: string;
      campaignName: string;
    }
  | { ok: false; error: string };

export async function executeAdAction(opts: {
  projectId: number;
  adId: string;
  action: AdAction;
  factor?: number;
  actorUserId: number | null; // null = AGENT (không phải admin tay)
  actorLabel?: string; // 'agent' | undefined → suy ra từ actorUserId
}): Promise<AdActionResult> {
  const { projectId, adId, action, actorUserId } = opts;
  if (!/^\d{5,}$/.test(adId)) return { ok: false, error: "invalid_ad_id" };

  const cfg = await db.query.projectAdConfigs.findFirst({
    where: eq(projectAdConfigs.projectId, projectId),
  });
  if (!cfg?.enabled || !cfg.fbTokenCipher)
    return { ok: false, error: "ads_not_configured" };
  let token: string;
  try {
    token = decryptSecret(cfg.fbTokenCipher);
  } catch {
    return { ok: false, error: "token_decrypt_failed" };
  }
  const at = `access_token=${encodeURIComponent(token)}`;

  // (2) FAIL-SAFE: token có ads_management (không tin caller).
  const perms = (await fetch(`${GRAPH}/me/permissions?${at}`, { cache: "no-store" })
    .then((r) => r.json())
    .catch(() => null)) as {
    data?: Array<{ permission?: string; status?: string }>;
  } | null;
  const hasWrite = (perms?.data ?? []).some(
    (p) => p.permission === "ads_management" && p.status === "granted",
  );
  if (!hasWrite) return { ok: false, error: "no_ads_management" };

  // (3) ad thuộc campaign prefix shop.
  const ad = (await fetch(
    `${GRAPH}/${adId}?fields=name,status,campaign{id,name},adset{id,name,daily_budget,status}&${at}`,
    { cache: "no-store" },
  )
    .then((r) => r.json())
    .catch(() => null)) as
    | (MetaErr & {
        name?: string;
        status?: string;
        campaign?: { id?: string; name?: string };
        adset?: { id?: string; daily_budget?: string; status?: string };
      })
    | null;
  if (!ad || ad.error)
    return { ok: false, error: ad?.error?.message || "meta_fetch_failed" };
  const campName = ad.campaign?.name ?? "";
  if (!SHOP_PREFIXES.some((p) => campName.startsWith(p)))
    return { ok: false, error: "ad_not_in_shop_campaign" };

  let before: string | number;
  let after: string | number;
  let metaRes: (MetaErr & Record<string, unknown>) | null;

  if (action === "pause" || action === "activate") {
    before = ad.status ?? "?";
    after = action === "pause" ? "PAUSED" : "ACTIVE";
    metaRes = (await fetch(`${GRAPH}/${adId}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ status: String(after), access_token: token }),
    })
      .then((r) => r.json())
      .catch(() => null)) as (MetaErr & Record<string, unknown>) | null;
  } else {
    // (4) scale: đọc daily_budget × factor, clamp trần +100%. CBO/lifetime (daily_budget=0)
    // → CHƯA hỗ trợ (báo lỗi, không đoán).
    const adsetId = ad.adset?.id;
    const cur = Number(ad.adset?.daily_budget ?? 0);
    if (!adsetId || !(cur > 0)) return { ok: false, error: "adset_no_daily_budget" };
    const f = Math.min(SCALE_CAP, Math.max(SCALE_FLOOR, opts.factor || 1));
    const next = Math.round(cur * f);
    before = cur;
    after = next;
    metaRes = (await fetch(`${GRAPH}/${adsetId}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ daily_budget: String(next), access_token: token }),
    })
      .then((r) => r.json())
      .catch(() => null)) as (MetaErr & Record<string, unknown>) | null;
  }

  if (!metaRes || metaRes.error)
    return { ok: false, error: metaRes?.error?.message || "meta_write_failed" };

  // (5) audit MỌI thao tác ghi (actorUserId null = agent).
  await db.insert(adminAudit).values({
    actorUserId: actorUserId ?? null,
    action: `ads_${action}`,
    targetType: "ads_ad",
    detail: {
      adId,
      adName: ad.name ?? "",
      campaignName: campName,
      action,
      before,
      after,
      actor: opts.actorLabel ?? (actorUserId ? "user" : "agent"),
      ...(action === "scale" ? { factor: opts.factor || 1 } : {}),
    },
  });

  return {
    ok: true,
    action,
    before,
    after,
    adName: ad.name ?? "",
    campaignName: campName,
  };
}
