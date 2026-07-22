import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit, projectAdConfigs } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { decryptSecret } from "@/lib/crypto";

// GHI META (bật/tắt/scale ad có sẵn) — admin/ql. Đường ghi tiền → nhiều lớp chặn:
//  1) auth admin/ql + membership project · 2) token PHẢI có ads_management (fail-safe kể cả
//  UI mở nút) · 3) ad PHẢI thuộc campaign prefix HCMAB/KBHC (fetch campaign, check tên) ·
//  4) scale clamp trần +100%/lần · 5) ghi admin_audit mọi thao tác (ai/khi/ad/trước→sau).
// TUYỆT ĐỐI KHÔNG tạo campaign/adset/creative (chủ shop set tay). Từng ad 1 (không hàng loạt).

const GRAPH = "https://graph.facebook.com/v21.0";
const SHOP_PREFIXES = ["HCMAB", "KBHC"];
const SCALE_CAP = 2.0; // trần cứng: tối đa +100%/lần
const SCALE_FLOOR = 0.1;

type MetaErr = { error?: { message?: string } };

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql");
  if (error) return error;

  const body = (await req.json().catch(() => null)) as {
    projectId?: number;
    adId?: string;
    action?: string;
    factor?: number;
  } | null;
  const projectId = Number(body?.projectId);
  const adId = String(body?.adId ?? "").trim();
  const action = String(body?.action ?? "");
  const factorRaw = Number(body?.factor);
  if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
  if (!/^\d{5,}$/.test(adId)) return jsonError(400, "invalid_ad_id");
  if (!["pause", "activate", "scale"].includes(action))
    return jsonError(400, "invalid_action");

  // ql: chỉ project mình là member (admin toàn quyền).
  if (user.role === "ql") {
    const memberIds = await getMemberProjectIds(user.id);
    if (!memberIds.includes(projectId)) return jsonError(403, "not_member");
  }

  const cfg = await db.query.projectAdConfigs.findFirst({
    where: eq(projectAdConfigs.projectId, projectId),
  });
  if (!cfg?.enabled || !cfg.fbTokenCipher) return jsonError(400, "ads_not_configured");
  let token: string;
  try {
    token = decryptSecret(cfg.fbTokenCipher);
  } catch {
    return jsonError(500, "token_decrypt_failed");
  }
  const at = `access_token=${encodeURIComponent(token)}`;

  // (2) FAIL-SAFE: verify token có ads_management ngay tại route (không tin UI).
  const perms = (await fetch(`${GRAPH}/me/permissions?${at}`, { cache: "no-store" })
    .then((r) => r.json())
    .catch(() => null)) as {
    data?: Array<{ permission?: string; status?: string }>;
  } | null;
  const hasWrite = (perms?.data ?? []).some(
    (p) => p.permission === "ads_management" && p.status === "granted",
  );
  if (!hasWrite) return jsonError(403, "no_ads_management");

  // (3) Fetch ad + campaign + adset → CHẶN nếu không thuộc campaign của shop.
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
  if (!ad || ad.error) return jsonError(502, ad?.error?.message || "meta_fetch_failed");
  const campName = ad.campaign?.name ?? "";
  if (!SHOP_PREFIXES.some((p) => campName.startsWith(p))) {
    return jsonError(403, "ad_not_in_shop_campaign");
  }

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
    // scale: đọc daily_budget hiện tại → × factor (clamp trần +100%). CBO/lifetime budget
    // → daily_budget=0 ở adset → CHƯA hỗ trợ (báo lỗi, không đoán).
    const adsetId = ad.adset?.id;
    const cur = Number(ad.adset?.daily_budget ?? 0);
    if (!adsetId || !(cur > 0)) return jsonError(400, "adset_no_daily_budget");
    const f = Math.min(SCALE_CAP, Math.max(SCALE_FLOOR, factorRaw || 1));
    const next = Math.round(cur * f);
    before = cur;
    after = next;
    metaRes = (await fetch(`${GRAPH}/${adsetId}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        daily_budget: String(next),
        access_token: token,
      }),
    })
      .then((r) => r.json())
      .catch(() => null)) as (MetaErr & Record<string, unknown>) | null;
  }

  if (!metaRes || metaRes.error) {
    return jsonError(502, metaRes?.error?.message || "meta_write_failed");
  }

  // (5) Audit MỌI thao tác ghi (targetId null vì adId là số lớn ngoài int; để trong detail).
  await db.insert(adminAudit).values({
    actorUserId: user.id,
    action: `ads_${action}`,
    targetType: "ads_ad",
    detail: {
      adId,
      adName: ad.name ?? "",
      campaignName: campName,
      action,
      before,
      after,
      ...(action === "scale" ? { factor: factorRaw || 1 } : {}),
    },
  });

  return NextResponse.json({ ok: true, action, before, after, adName: ad.name ?? "" });
}
