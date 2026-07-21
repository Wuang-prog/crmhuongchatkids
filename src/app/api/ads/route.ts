import { NextRequest, NextResponse } from "next/server";
import { and, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, projectAdConfigs } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { decryptSecret } from "@/lib/crypto";
import {
  fetchCampaignInsights,
  isValidAdPreset,
  type AdPreset,
} from "@/lib/meta-ads";
import { presetToVnRange } from "@/lib/format";

// Cache 60s: Meta API tính rate limit, đừng đập mỗi lần đổi tab/preset.
type CacheVal = { at: number; body: unknown };
const cache = new Map<string, CacheVal>();
const TTL = 60_000;

function parseIds(v: string | null): string[] {
  return (v || "").split(",").map((s) => s.trim()).filter(Boolean);
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql");
  if (error) return error;

  const sp = req.nextUrl.searchParams;
  const projectId = Number(sp.get("project"));
  if (!Number.isInteger(projectId)) return jsonError(400, "project_required");

  // ql phải là member của project; admin toàn quyền.
  if (user.role === "ql") {
    const memberIds = await getMemberProjectIds(user.id);
    if (!memberIds.includes(projectId)) return jsonError(403, "not_member");
  }

  const presetRaw = sp.get("preset");
  const preset: AdPreset = isValidAdPreset(presetRaw) ? presetRaw : "today";
  const campaignIds = parseIds(sp.get("campaign_ids"));

  const cacheKey = `${projectId}:${preset}:${campaignIds.slice().sort().join(",")}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL) {
    return NextResponse.json({ ...(hit.body as object), cached: true });
  }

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

  // Meta insights (spend / lead pixel theo campaign)
  const meta = await fetchCampaignInsights(
    cfg.fbAdAccountId,
    token,
    preset,
    campaignIds,
  );
  if (!meta.ok) {
    return NextResponse.json({ ok: false, error: meta.error }, { status: 502 });
  }

  // Đối chiếu NỘI BỘ: lead thật + đơn chốt + doanh thu từ DB CRM, gom theo
  // campaign_id (source_meta.campaign_id), cùng khung thời gian VN với Meta.
  const closedStatuses = sql`status in ('chot','len_don')`;
  const cidExpr = sql<string>`${leads.sourceMeta}->>'campaign_id'`;
  const range = presetToVnRange(preset);
  const baseConds = [eq(leads.projectId, projectId)];
  if (range) {
    baseConds.push(gte(leads.createdAt, new Date(`${range.from}T00:00:00+07:00`)));
    baseConds.push(lte(leads.createdAt, new Date(`${range.to}T23:59:59.999+07:00`)));
  }
  // conds cho BẢNG per-campaign (lọc theo danh sách theo dõi nếu có).
  const conds = [...baseConds];
  if (campaignIds.length > 0) {
    conds.push(inArray(cidExpr, campaignIds));
  }

  const crmRows = await db
    .select({
      cid: cidExpr,
      leads: sql<number>`count(*)::int`,
      closed: sql<number>`count(*) filter (where ${closedStatuses})::int`,
      revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})) filter (where ${closedStatuses}), 0)::bigint`,
    })
    .from(leads)
    .where(and(...conds))
    .groupBy(cidExpr);

  const crmByCid = new Map<string, { leads: number; closed: number; revenue: number }>();
  for (const r of crmRows) {
    crmByCid.set(r.cid ?? "(không có campaign)", {
      leads: Number(r.leads),
      closed: Number(r.closed),
      revenue: Number(r.revenue),
    });
  }

  // Hợp nhất: mọi campaign xuất hiện ở Meta HOẶC ở CRM.
  const allIds = new Set<string>([
    ...Object.keys(meta.campaigns),
    ...crmByCid.keys(),
  ]);
  const rows = [...allIds].map((cid) => {
    const m = meta.campaigns[cid];
    const c = crmByCid.get(cid) ?? { leads: 0, closed: 0, revenue: 0 };
    const spend = m?.spend ?? 0;
    return {
      campaignId: cid,
      campaignName: m?.campaignName || "",
      spend,
      impressions: m?.impressions ?? 0,
      clicks: m?.clicks ?? 0,
      leadPixel: m?.leadPixel ?? 0,
      crmLeads: c.leads,
      crmClosed: c.closed,
      crmRevenue: c.revenue,
      // CPL/CPA/ROAS THẬT tính từ lead/đơn CRM (null khi không đủ mẫu số)
      cpl: c.leads > 0 && spend > 0 ? spend / c.leads : null,
      cpa: c.closed > 0 && spend > 0 ? spend / c.closed : null,
      roas: spend > 0 && c.revenue > 0 ? c.revenue / spend : null,
    };
  });

  // Sắp xếp: có chi phí trước (spend giảm dần), rồi tới campaign 0 spend.
  rows.sort((a, b) => b.spend - a.spend || b.crmRevenue - a.crmRevenue);

  const totals = rows.reduce(
    (t, r) => ({
      spend: t.spend + r.spend,
      leadPixel: t.leadPixel + r.leadPixel,
      crmLeads: t.crmLeads + r.crmLeads,
      crmClosed: t.crmClosed + r.crmClosed,
      crmRevenue: t.crmRevenue + r.crmRevenue,
    }),
    { spend: 0, leadPixel: 0, crmLeads: 0, crmClosed: 0, crmRevenue: 0 },
  );

  // DOANH THU = theo NGÀY CHỐT (closed_at trong kỳ) — số TÀI CHÍNH, khớp Báo cáo
  // tháng/Dashboard. KHÁC các chỉ số ads phía trên (theo lead SINH trong kỳ = đo
  // hiệu quả quảng cáo, vì gắn với chi tiêu). fullClose = toàn bộ đơn chốt trong kỳ;
  // trackedClose = phần từ campaign đang theo dõi → "ngoài danh sách" = full − theo dõi.
  const closeConds = [eq(leads.projectId, projectId), isNotNull(leads.closedAt)];
  if (range) {
    closeConds.push(gte(leads.closedAt, new Date(`${range.from}T00:00:00+07:00`)));
    closeConds.push(lte(leads.closedAt, new Date(`${range.to}T23:59:59.999+07:00`)));
  }
  const [fullClose] = await db
    .select({
      closed: sql<number>`count(*)::int`,
      revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
    })
    .from(leads)
    .where(and(...closeConds));
  const [trackedClose] =
    campaignIds.length > 0
      ? await db
          .select({
            closed: sql<number>`count(*)::int`,
            revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
          })
          .from(leads)
          .where(and(...closeConds, inArray(cidExpr, campaignIds)))
      : [{ closed: Number(fullClose.closed), revenue: Number(fullClose.revenue) }];

  const body = {
    ok: true,
    preset,
    account: { name: meta.accountName, currency: meta.currency },
    currencyWarning: meta.currency.toUpperCase() !== "VND" ? meta.currency : null,
    // TK ads khác múi giờ VN → khung ngày Meta lệch khung lọc CRM (biên ngày).
    timezoneWarning:
      meta.timezone && meta.timezone !== "Asia/Ho_Chi_Minh"
        ? meta.timezone
        : null,
    rows,
    totals: {
      ...totals,
      cpl: totals.crmLeads > 0 && totals.spend > 0 ? totals.spend / totals.crmLeads : null,
      cpa: totals.crmClosed > 0 && totals.spend > 0 ? totals.spend / totals.crmClosed : null,
      roas: totals.spend > 0 && totals.crmRevenue > 0 ? totals.crmRevenue / totals.spend : null,
      // Doanh thu theo NGÀY CHỐT (card Doanh thu hiện số này). trackedClose = phần
      // từ campaign theo dõi → breakdown "theo dõi / ngoài danh sách" (cùng ngày chốt).
      fullRevenue: Number(fullClose.revenue),
      fullClosed: Number(fullClose.closed),
      trackedCloseRevenue: Number(trackedClose.revenue),
      trackedCloseClosed: Number(trackedClose.closed),
    },
    cached: false,
  };
  cache.set(cacheKey, { at: Date.now(), body });
  return NextResponse.json(body);
}
