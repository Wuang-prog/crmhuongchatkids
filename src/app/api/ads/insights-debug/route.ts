import { NextRequest, NextResponse } from "next/server";
import { and, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, projectAdConfigs } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { decryptSecret } from "@/lib/crypto";
import { normalizeAdAccountId } from "@/lib/meta-ads";
import { vnDateString } from "@/lib/format";

// ROUTE CHẨN ĐOÁN — CHỈ ĐỌC. Chạy trên prod/preview nơi ADS_TOKEN_SECRET đúng → tự giải
// mã token ads trong DB (KHÔNG lộ token ra ngoài) và gọi Meta Insights (GET, read-only)
// tách phễu CPL: level=ad + breakdowns (age/gender/placement/region) + ghép lead/chốt CRM
// theo ad_id (webhook only). Không ghi DB, không POST Meta. Bảo vệ bằng auth admin.

const GRAPH_VERSION = "v21.0";

// Giống meta-ads.ts: lấy MAX các action_type mang nghĩa "lead" (không cộng dồn tránh trùng).
const LEAD_ACTION_TYPES = new Set([
  "lead",
  "onsite_conversion.lead_grouped",
  "offsite_conversion.fb_pixel_lead",
  "onsite_conversion.messaging_conversation_started_7d",
]);
function leadFromActions(
  actions: Array<{ action_type?: string; value?: string }> | undefined,
): number {
  if (!actions) return 0;
  let max = 0;
  for (const a of actions) {
    if (a.action_type && LEAD_ACTION_TYPES.has(a.action_type)) {
      max = Math.max(max, Number(a.value) || 0);
    }
  }
  return max;
}

type InsightRow = Record<string, unknown> & {
  actions?: Array<{ action_type?: string; value?: string }>;
};

// GET Meta có phân trang (theo paging.next), tối đa vài trang. Trả {ok,data|error}.
async function fbGetAll(
  url: string,
): Promise<{ ok: true; data: InsightRow[] } | { ok: false; error: string }> {
  const rows: InsightRow[] = [];
  let next: string | null = url;
  let guard = 0;
  while (next && guard < 12) {
    guard++;
    const res: Response = await fetch(next, { cache: "no-store" });
    const json: { data?: InsightRow[]; paging?: { next?: string }; error?: { message?: string } } =
      await res.json().catch(() => ({}));
    if (!res.ok || json.error) {
      return { ok: false, error: json.error?.message || `HTTP ${res.status}` };
    }
    for (const r of json.data ?? []) rows.push(r);
    next = json.paging?.next ?? null;
  }
  return { ok: true, data: rows };
}

const num = (v: unknown) => Number(v) || 0;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin");
  if (error) return error;

  const sp = req.nextUrl.searchParams;
  const projectId = Number(sp.get("project"));
  if (!Number.isInteger(projectId)) return jsonError(400, "project_required");

  // Admin toàn quyền; giữ guard member cho nhất quán nếu sau này mở cho ql.
  if (user.role === "ql") {
    const memberIds = await getMemberProjectIds(user.id);
    if (!memberIds.includes(projectId)) return jsonError(403, "not_member");
  }

  // Cửa sổ webhook sạch mặc định: 21/07 → hôm nay (giờ VN). Cho override qua query.
  const since = YMD.test(sp.get("since") || "") ? sp.get("since")! : "2026-07-21";
  const until = YMD.test(sp.get("until") || "") ? sp.get("until")! : vnDateString();

  const cfg = await db.query.projectAdConfigs.findFirst({
    where: eq(projectAdConfigs.projectId, projectId),
  });
  if (!cfg?.enabled || !cfg.fbAdAccountId || !cfg.fbTokenCipher) {
    return jsonError(400, "ads_not_configured");
  }

  let token: string;
  try {
    token = decryptSecret(cfg.fbTokenCipher);
  } catch {
    return jsonError(500, "token_decrypt_failed");
  }

  const acct = normalizeAdAccountId(cfg.fbAdAccountId);
  const tr = encodeURIComponent(JSON.stringify({ since, until }));
  const at = `access_token=${encodeURIComponent(token)}`;
  const base = `https://graph.facebook.com/${GRAPH_VERSION}`;

  // 1) Thông tin tài khoản (đơn vị tiền + múi giờ — cảnh báo lệch biên ngày).
  const acctRes = await fetch(
    `${base}/${acct}?fields=name,currency,timezone_name&${at}`,
    { cache: "no-store" },
  ).then((r) => r.json()).catch(() => ({}));

  // 2) Insights cấp AD (không breakdown) — phễu per-ad.
  const adFields =
    "campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,cpm,ctr,cpc,inline_link_clicks,actions";
  const adRes = await fbGetAll(
    `${base}/${acct}/insights?level=ad&fields=${adFields}&time_range=${tr}&limit=500&${at}`,
  );

  // 3) Breakdowns cấp tài khoản — mỗi chiều 1 lời gọi (Meta không cho gộp tùy tiện).
  //    region có thể bị từ chối tùy tài khoản → bắt lỗi riêng, không làm hỏng cả route.
  const bkFields = "spend,impressions,cpm,ctr,cpc,inline_link_clicks,actions";
  const BREAKDOWNS = [
    "age",
    "gender",
    "publisher_platform",
    "platform_position",
    "region",
  ] as const;
  const breakdowns: Record<string, unknown[]> = {};
  const errors: Record<string, string> = {};
  await Promise.all(
    BREAKDOWNS.map(async (bk) => {
      const r = await fbGetAll(
        `${base}/${acct}/insights?level=account&fields=${bkFields}&breakdowns=${bk}&time_range=${tr}&limit=500&${at}`,
      );
      if (!r.ok) {
        errors[bk] = r.error;
        return;
      }
      breakdowns[bk] = r.data.map((row) => ({
        segment:
          (row[bk] as string) ??
          (row["age"] as string) ??
          (row["gender"] as string) ??
          "?",
        spend: num(row.spend),
        impressions: num(row.impressions),
        cpm: num(row.cpm),
        ctr: num(row.ctr),
        cpc: num(row.cpc),
        linkClicks: num(row.inline_link_clicks),
        leadPixel: leadFromActions(row.actions),
      }));
    }),
  );

  // 4) CRM join theo ad_id — webhook only (loại import), cùng cửa sổ. lead theo created,
  //    chốt/doanh thu theo cohort created (đơn của lead do ad này sinh, đã chốt tới giờ).
  const adIdExpr = sql<string>`${leads.sourceMeta}->>'ad_id'`;
  const notImported = sql`not (${leads.sourceMeta} ? 'imported')`;
  const closed = sql`${leads.status} in ('chot','len_don')`;
  const fromD = new Date(`${since}T00:00:00+07:00`);
  const toD = new Date(`${until}T23:59:59.999+07:00`);
  const crmRows = await db
    .select({
      ad: adIdExpr,
      leads: sql<number>`count(*)::int`,
      closed: sql<number>`count(*) filter (where ${closed})::int`,
      revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})) filter (where ${closed}), 0)::bigint`,
    })
    .from(leads)
    .where(
      and(
        eq(leads.projectId, projectId),
        notImported,
        gte(leads.createdAt, fromD),
        lte(leads.createdAt, toD),
      ),
    )
    .groupBy(adIdExpr);
  const crmByAd = new Map<string, { leads: number; closed: number; revenue: number }>();
  for (const r of crmRows) {
    crmByAd.set(r.ad ?? "(no ad)", {
      leads: Number(r.leads),
      closed: Number(r.closed),
      revenue: Number(r.revenue),
    });
  }

  // 5) Ghép Meta ad-level với CRM → bảng phễu.
  const perAd = adRes.ok
    ? adRes.data.map((row) => {
        const adId = String(row.ad_id ?? "");
        const c = crmByAd.get(adId) ?? { leads: 0, closed: 0, revenue: 0 };
        const spend = num(row.spend);
        const linkClicks = num(row.inline_link_clicks);
        return {
          campaignId: String(row.campaign_id ?? ""),
          campaignName: String(row.campaign_name ?? ""),
          adsetId: String(row.adset_id ?? ""),
          adsetName: String(row.adset_name ?? ""),
          adId,
          adName: String(row.ad_name ?? ""),
          spend,
          impressions: num(row.impressions),
          cpm: num(row.cpm),
          ctr: num(row.ctr), // % (Meta trả sẵn)
          cpc: num(row.cpc),
          linkClicks,
          leadPixel: leadFromActions(row.actions),
          crmLeads: c.leads,
          crmClosed: c.closed,
          crmRevenue: c.revenue,
          // CVR landing THẬT = lead CRM / link click Meta (bấm vào landing → điền form).
          cvrLanding: linkClicks > 0 ? c.leads / linkClicks : null,
          cpl: c.leads > 0 && spend > 0 ? spend / c.leads : null,
          cpa: c.closed > 0 && spend > 0 ? spend / c.closed : null,
          roas: spend > 0 && c.revenue > 0 ? c.revenue / spend : null,
        };
      })
    : [];
  perAd.sort((a, b) => b.spend - a.spend);

  return NextResponse.json({
    ok: true,
    project: projectId,
    window: { since, until },
    account: {
      name: acctRes?.name ?? acct,
      currency: acctRes?.currency ?? "?",
      timezone: acctRes?.timezone_name ?? "?",
    },
    timezoneWarning:
      acctRes?.timezone_name && acctRes.timezone_name !== "Asia/Ho_Chi_Minh"
        ? acctRes.timezone_name
        : null,
    adError: adRes.ok ? null : adRes.error,
    perAd,
    breakdowns,
    breakdownErrors: errors,
    note:
      "CRM leads/closed/revenue = webhook thật (loại import), cohort created trong cửa sổ. " +
      "CTR là % Meta trả sẵn. cvrLanding = crmLeads/linkClicks.",
  });
}
