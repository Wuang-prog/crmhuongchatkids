import { NextRequest, NextResponse } from "next/server";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, projectAdConfigs } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { decryptSecret } from "@/lib/crypto";
import { normalizeAdAccountId } from "@/lib/meta-ads";
import { vnDateString } from "@/lib/format";

// ROUTE CHẨN ĐOÁN — CHỈ ĐỌC. Chạy trên prod/preview nơi ADS_TOKEN_SECRET đúng → tự giải
// mã token ads trong DB (KHÔNG lộ token) và gọi Meta Insights (GET, read-only) tách phễu
// CPL. LỌC theo campaign của SHOP (prefix tên, mặc định HCMAB/KBHC) — bỏ campaign account
// khác (HCK-Video, Quân-Collagen...) khỏi CẢ perAd LẪN breakdowns. Không ghi DB, không POST.

const GRAPH_VERSION = "v21.0";

// 2 "whale" (ngốn tiền nhất) — trả breakdown giới tính/tuổi RIÊNG để soi hút sai tệp nào.
const WHALES = [
  { label: "D3K2-3", adId: "120247451895430634" },
  { label: "CANXI-3", adId: "120247445245350634" },
];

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

type Row = Record<string, unknown> & {
  actions?: Array<{ action_type?: string; value?: string }>;
};

async function fbGetAll(
  url: string,
): Promise<{ ok: true; data: Row[] } | { ok: false; error: string }> {
  const rows: Row[] = [];
  let next: string | null = url;
  let guard = 0;
  while (next && guard < 20) {
    guard++;
    const res: Response = await fetch(next, { cache: "no-store" });
    const json: { data?: Row[]; paging?: { next?: string }; error?: { message?: string } } =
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
const enc = (o: unknown) => encodeURIComponent(JSON.stringify(o));
const vnd = (n: number) => Math.round(n).toLocaleString("vi-VN") + "₫";

// Trung vị các giá trị > 0 (benchmark theo chính account, không hardcode ngưỡng tuyệt đối).
function median(arr: number[]): number {
  const s = arr.filter((x) => x > 0).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}

type AdLabel = "scale" | "hold" | "cut" | "insufficient";
type AdInput = {
  spend: number;
  linkClicks: number;
  crmLeads: number;
  cvrLanding: number | null;
  roas: number | null;
};
/**
 * Chấm điểm 1 ad → nhãn + lý do. Ngưỡng THEO account (trung vị), không tuyệt đối.
 * GUARD đủ data: <50 click HOẶC <3 lead → "chưa đủ data", TUYỆT ĐỐI không đề xuất tắt
 * (kết luận non trên mẫu nhỏ = tắt nhầm ad tốt).
 */
function labelAd(
  a: AdInput,
  bench: { medCvr: number; medRoas: number; medSpend: number },
): { label: AdLabel; reason: string } {
  if (a.linkClicks < 50 || a.crmLeads < 3) {
    return {
      label: "insufficient",
      reason: `Chưa đủ data (${a.linkClicks} click · ${a.crmLeads} lead) — cần ≥50 click & ≥3 lead mới chấm, chưa đề xuất tắt.`,
    };
  }
  const cvr = a.cvrLanding ?? 0;
  const roas = a.roas ?? 0;
  const cvrPct = (cvr * 100).toFixed(1);
  const medCvrPct = (bench.medCvr * 100).toFixed(1);
  // 🔴 CẮT: CVR đáy (< nửa trung vị) + spend lớn (≥ trung vị) — đốt tiền, ra ít.
  if (a.cvrLanding != null && cvr < bench.medCvr * 0.5 && a.spend >= bench.medSpend) {
    return {
      label: "cut",
      reason: `CVR ${cvrPct}% < nửa TB (${medCvrPct}%), spend ${vnd(a.spend)} cao${roas > 0 ? `, ROAS ${roas.toFixed(1)}` : ", chưa ra doanh thu"} → cân nhắc TẮT / GIẢM.`,
    };
  }
  // 🟢 SCALE: ROAS ≥ trung vị & CVR ≥ trung vị — nhân hiệu quả.
  if (a.roas != null && roas >= bench.medRoas && cvr >= bench.medCvr) {
    return {
      label: "scale",
      reason: `ROAS ${roas.toFixed(1)} ≥ TB ${bench.medRoas.toFixed(1)}, CVR ${cvrPct}% ≥ TB ${medCvrPct}% → nên SCALE.`,
    };
  }
  // 🟡 GIỮ.
  return {
    label: "hold",
    reason: `CVR ${cvrPct}%, ROAS ${roas > 0 ? roas.toFixed(1) : "—"} quanh TB → giữ, theo dõi thêm.`,
  };
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin");
  if (error) return error;

  const sp = req.nextUrl.searchParams;
  const projectId = Number(sp.get("project"));
  if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
  if (user.role === "ql") {
    const memberIds = await getMemberProjectIds(user.id);
    if (!memberIds.includes(projectId)) return jsonError(403, "not_member");
  }

  const since = YMD.test(sp.get("since") || "") ? sp.get("since")! : "2026-07-21";
  const until = YMD.test(sp.get("until") || "") ? sp.get("until")! : vnDateString();
  // Prefix tên campaign của shop — chỉ giữ campaign bắt đầu bằng 1 trong các prefix này.
  const prefixes = (sp.get("prefixes") || "HCMAB,KBHC")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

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

  // ?checkPerms=1 — kiểm quyền token cho PHẦN 3 (ghi Meta bật/tắt ad). Cần `ads_management`;
  // chỉ `ads_read` = KHÔNG ghi được. Chỉ đọc /me/permissions, không thay đổi gì.
  if (sp.get("checkPerms") === "1") {
    const perms = (await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/me/permissions?access_token=${encodeURIComponent(token)}`,
      { cache: "no-store" },
    )
      .then((r) => r.json())
      .catch(() => null)) as {
      data?: Array<{ permission?: string; status?: string }>;
      error?: { message?: string };
    } | null;
    if (!perms || perms.error) {
      return NextResponse.json({
        ok: false,
        checkPerms: true,
        error: perms?.error?.message || "Không gọi được /me/permissions",
      });
    }
    const granted = new Set(
      (perms.data ?? [])
        .filter((p) => p.status === "granted")
        .map((p) => p.permission),
    );
    const canWrite = granted.has("ads_management");
    return NextResponse.json({
      ok: true,
      checkPerms: true,
      canWrite,
      ads_management: canWrite,
      ads_read: granted.has("ads_read"),
      allGranted: [...granted],
      note: canWrite
        ? "Token CÓ ads_management → PHẦN 3 (bật/tắt ad qua Meta) BUILD ĐƯỢC."
        : "Token CHỈ ads_read (THIẾU ads_management) → PHẦN 3 CHƯA ghi được. Cần cấp lại token có scope ads_management.",
    });
  }

  const acct = normalizeAdAccountId(cfg.fbAdAccountId);
  const tr = enc({ since, until });
  const at = `access_token=${encodeURIComponent(token)}`;
  const base = `https://graph.facebook.com/${GRAPH_VERSION}`;
  const withActions = "spend,impressions,cpm,ctr,cpc,inline_link_clicks,actions";
  const noActions = "spend,impressions,cpm,ctr,cpc,inline_link_clicks"; // cho placement (tránh #100)

  // 0) Account meta.
  const acctRes = await fetch(
    `${base}/${acct}?fields=name,currency,timezone_name&${at}`,
    { cache: "no-store" },
  ).then((r) => r.json()).catch(() => ({}));

  // 1) Danh sách campaign của account → lọc theo prefix tên → lấy campaign_id "của shop".
  const campList = await fbGetAll(
    `${base}/${acct}/campaigns?fields=id,name&limit=500&${at}`,
  );
  const myCampaigns = campList.ok
    ? campList.data
        .map((c) => ({ id: String(c.id ?? ""), name: String(c.name ?? "") }))
        .filter((c) => prefixes.some((p) => c.name.startsWith(p)))
    : [];
  const myIds = myCampaigns.map((c) => c.id);
  const mySet = new Set(myIds);
  // Filter campaign.id IN [của shop] — áp cho MỌI call insights (perAd + breakdowns).
  const campFilter =
    myIds.length > 0
      ? `&filtering=${enc([{ field: "campaign.id", operator: "IN", value: myIds }])}`
      : "";

  // 2) Insights cấp AD (chỉ campaign của shop).
  const adFields =
    "campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,cpm,ctr,cpc,inline_link_clicks,actions";
  const adRes = await fbGetAll(
    `${base}/${acct}/insights?level=ad&fields=${adFields}&time_range=${tr}&limit=500${campFilter}&${at}`,
  );

  // 3) Breakdowns cấp account NHƯNG chỉ trên campaign của shop (filtering campaign.id).
  //    placement (platform_position) bỏ actions → tránh combo (action_type,platform_position) #100.
  const errors: Record<string, string> = {};
  async function breakdown(bk: string, includeActions: boolean) {
    const fields = includeActions ? withActions : noActions;
    const r = await fbGetAll(
      `${base}/${acct}/insights?level=account&fields=${fields}&breakdowns=${bk}&time_range=${tr}&limit=500${campFilter}&${at}`,
    );
    if (!r.ok) {
      errors[bk] = r.error;
      return [] as unknown[];
    }
    return r.data.map((row) => ({
      segment: String(row[bk] ?? "?"),
      spend: num(row.spend),
      impressions: num(row.impressions),
      cpm: num(row.cpm),
      ctr: num(row.ctr),
      cpc: num(row.cpc),
      linkClicks: num(row.inline_link_clicks),
      leadPixel: includeActions ? leadFromActions(row.actions) : null,
    }));
  }
  const [age, gender, region, publisher_platform, platform_position] =
    await Promise.all([
      breakdown("age", true),
      breakdown("gender", true),
      breakdown("region", true),
      breakdown("publisher_platform", true),
      breakdown("platform_position", false), // bỏ actions
    ]);

  // 4) Breakdown RIÊNG cho 2 whale: giới tính + tuổi của CHÍNH ad đó (filtering ad.id).
  async function whaleBreakdown(adId: string, bk: string) {
    const filter = `&filtering=${enc([{ field: "ad.id", operator: "IN", value: [adId] }])}`;
    const r = await fbGetAll(
      `${base}/${acct}/insights?level=ad&fields=${withActions}&breakdowns=${bk}&time_range=${tr}&limit=500${filter}&${at}`,
    );
    if (!r.ok) return { error: r.error };
    return {
      rows: r.data.map((row) => ({
        segment: String(row[bk] ?? "?"),
        spend: num(row.spend),
        impressions: num(row.impressions),
        cpm: num(row.cpm),
        ctr: num(row.ctr),
        cpc: num(row.cpc),
        linkClicks: num(row.inline_link_clicks),
        leadPixel: leadFromActions(row.actions),
      })),
    };
  }
  const whales = await Promise.all(
    WHALES.map(async (w) => ({
      label: w.label,
      adId: w.adId,
      byGender: await whaleBreakdown(w.adId, "gender"),
      byAge: await whaleBreakdown(w.adId, "age"),
    })),
  );

  // 5) CRM join — webhook thật (loại import), cohort created trong cửa sổ. Match theo
  //    ad_id/campaign_id GLOBAL (không khóa projectId) vì HCMAB+KBHC chung 1 ad account →
  //    lead của cả 2 project đều gắn đúng ad. campaign_id/ad_id là duy nhất toàn cục.
  const adIdExpr = sql<string>`${leads.sourceMeta}->>'ad_id'`;
  const cidExpr = sql<string>`${leads.sourceMeta}->>'campaign_id'`;
  const notImported = sql`not (${leads.sourceMeta} ? 'imported')`;
  const closed = sql`${leads.status} in ('chot','len_don')`;
  const fromD = new Date(`${since}T00:00:00+07:00`);
  const toD = new Date(`${until}T23:59:59.999+07:00`);
  const winConds = and(notImported, gte(leads.createdAt, fromD), lte(leads.createdAt, toD));

  const crmAdRows = await db
    .select({
      k: adIdExpr,
      leads: sql<number>`count(*)::int`,
      closed: sql<number>`count(*) filter (where ${closed})::int`,
      revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})) filter (where ${closed}), 0)::bigint`,
    })
    .from(leads)
    .where(winConds)
    .groupBy(adIdExpr);
  const crmByAd = new Map<string, { leads: number; closed: number; revenue: number }>();
  for (const r of crmAdRows)
    crmByAd.set(r.k ?? "(no ad)", {
      leads: Number(r.leads),
      closed: Number(r.closed),
      revenue: Number(r.revenue),
    });

  const crmCampRows = await db
    .select({
      k: cidExpr,
      leads: sql<number>`count(*)::int`,
      closed: sql<number>`count(*) filter (where ${closed})::int`,
      revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})) filter (where ${closed}), 0)::bigint`,
    })
    .from(leads)
    .where(winConds)
    .groupBy(cidExpr);
  const crmByCamp = new Map<string, { leads: number; closed: number; revenue: number }>();
  for (const r of crmCampRows)
    crmByCamp.set(r.k ?? "", {
      leads: Number(r.leads),
      closed: Number(r.closed),
      revenue: Number(r.revenue),
    });

  // 6) perAd (đã lọc campaign shop) + CRM.
  const perAd = (adRes.ok ? adRes.data : [])
    .filter((row) => mySet.size === 0 || mySet.has(String(row.campaign_id ?? "")))
    .map((row) => {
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
        ctr: num(row.ctr),
        cpc: num(row.cpc),
        linkClicks,
        leadPixel: leadFromActions(row.actions),
        crmLeads: c.leads,
        crmClosed: c.closed,
        crmRevenue: c.revenue,
        cvrLanding: linkClicks > 0 ? c.leads / linkClicks : null,
        cpl: c.leads > 0 && spend > 0 ? spend / c.leads : null,
        cpa: c.closed > 0 && spend > 0 ? spend / c.closed : null,
        roas: spend > 0 && c.revenue > 0 ? c.revenue / spend : null,
      };
    });
  perAd.sort((a, b) => b.spend - a.spend);

  // 6b) CHẤM ĐIỂM từng ad → nhãn 🟢 scale / 🟡 hold / 🔴 cut / ⚪ chưa đủ data.
  //     Benchmark = TRUNG VỊ của các ad ĐỦ DATA (≥50 click & ≥3 lead) — theo chính
  //     account, không hardcode ngưỡng. medSpend lấy trên MỌI ad (để định nghĩa "spend lớn").
  const eligible = perAd.filter((a) => a.linkClicks >= 50 && a.crmLeads >= 3);
  const bench = {
    medCvr: median(eligible.map((a) => a.cvrLanding ?? 0)),
    medRoas: median(eligible.map((a) => a.roas ?? 0)),
    medSpend: median(perAd.map((a) => a.spend)),
  };
  // Trạng thái ad (ACTIVE/PAUSED) — để UI hiện nút Tắt vs Bật đúng (PHẦN 3). Read-only.
  const adsStatus = await fbGetAll(
    `${base}/${acct}/ads?fields=id,status&limit=500&${at}`,
  );
  const statusMap = new Map(
    adsStatus.ok ? adsStatus.data.map((a) => [String(a.id), String(a.status)]) : [],
  );
  const perAdScored = perAd.map((a) => ({
    ...a,
    status: statusMap.get(a.adId) ?? "?",
    ...labelAd(a, bench),
  }));

  // 7) byCampaignMine — tổng mỗi campaign của shop (Meta gộp từ perAd + CRM theo campaign).
  const byCampaignMine = myCampaigns
    .map((mc) => {
      const ads = perAd.filter((a) => a.campaignId === mc.id);
      const spend = ads.reduce((s, a) => s + a.spend, 0);
      const impressions = ads.reduce((s, a) => s + a.impressions, 0);
      const linkClicks = ads.reduce((s, a) => s + a.linkClicks, 0);
      const leadPixel = ads.reduce((s, a) => s + a.leadPixel, 0);
      const crm = crmByCamp.get(mc.id) ?? { leads: 0, closed: 0, revenue: 0 };
      return {
        campaignId: mc.id,
        campaignName: mc.name,
        spend,
        impressions,
        cpm: impressions > 0 ? (spend / impressions) * 1000 : null,
        linkClicks,
        leadPixel,
        crmLeads: crm.leads,
        crmClosed: crm.closed,
        crmRevenue: crm.revenue,
        cvrLanding: linkClicks > 0 ? crm.leads / linkClicks : null,
        cpl: crm.leads > 0 && spend > 0 ? spend / crm.leads : null,
        cpa: crm.closed > 0 && spend > 0 ? spend / crm.closed : null,
        roas: spend > 0 && crm.revenue > 0 ? crm.revenue / spend : null,
      };
    })
    .sort((a, b) => b.spend - a.spend);

  return NextResponse.json({
    ok: true,
    project: projectId,
    window: { since, until },
    prefixes,
    account: {
      name: acctRes?.name ?? acct,
      currency: acctRes?.currency ?? "?",
      timezone: acctRes?.timezone_name ?? "?",
    },
    myCampaigns,
    campaignListError: campList.ok ? null : campList.error,
    adError: adRes.ok ? null : adRes.error,
    byCampaignMine,
    benchmarks: bench, // trung vị CVR/ROAS/spend (ngưỡng chấm điểm)
    perAd: perAdScored,
    whales,
    breakdowns: { age, gender, region, publisher_platform, platform_position },
    breakdownErrors: errors,
    note:
      "Đã LỌC campaign theo prefix (mặc định HCMAB,KBHC) qua filtering campaign.id — perAd & breakdowns chỉ gồm campaign của shop. " +
      "CRM webhook thật (loại import), cohort created trong cửa sổ, match ad_id/campaign_id global. " +
      "platform_position bỏ actions (leadPixel=null) để tránh lỗi #100. whales = breakdown giới tính/tuổi riêng từng whale.",
  });
}
