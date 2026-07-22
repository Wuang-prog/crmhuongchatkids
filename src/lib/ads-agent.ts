import "server-only";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  agentConfig,
  agentDecisions,
  leads,
  projectAdConfigs,
} from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { normalizeAdAccountId } from "@/lib/meta-ads";
import { vnDateString } from "@/lib/format";

// ════════════════════════════════════════════════════════════════════════════
// ADS AGENT — logic tối ưu ad TỰ ĐỘNG. QUYẾT ĐỊNH BẰNG RULE SỐ CỨNG (không để LLM
// quyết tắt/scale). GĐ1 SHADOW: sinh quyết định + ghi agent_decisions, KHÔNG ghi Meta.
// Chỉ đụng camp prefix HCMAB/KBHC. KHÔNG tạo camp/adset/creative.
// ════════════════════════════════════════════════════════════════════════════

const GRAPH = "https://graph.facebook.com/v21.0";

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
  for (const a of actions)
    if (a.action_type && LEAD_ACTION_TYPES.has(a.action_type))
      max = Math.max(max, Number(a.value) || 0);
  return max;
}
const num = (v: unknown) => Number(v) || 0;
function median(arr: number[]): number {
  const s = arr.filter((x) => x > 0).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}

type Row = Record<string, unknown> & {
  actions?: Array<{ action_type?: string; value?: string }>;
};
async function fbGetAll(url: string): Promise<Row[]> {
  const rows: Row[] = [];
  let next: string | null = url;
  let g = 0;
  while (next && g < 20) {
    g++;
    const res: Response = await fetch(next, { cache: "no-store" });
    const j: { data?: Row[]; paging?: { next?: string }; error?: unknown } =
      await res.json().catch(() => ({}));
    if (!res.ok || j.error) break;
    for (const r of j.data ?? []) rows.push(r);
    next = j.paging?.next ?? null;
  }
  return rows;
}

export type AgentLabel = "scale" | "hold" | "cut" | "insufficient";
export type ScoredAd = {
  adId: string;
  adName: string;
  adsetId: string;
  campaignName: string;
  status: string;
  spend: number;
  ctr: number;
  linkClicks: number;
  leadPixel: number;
  crmLeads: number;
  crmRevenue: number;
  cvr: number | null;
  cpl: number | null;
  roas: number | null;
  label: AgentLabel;
};

/** Nhãn ad theo TRUNG VỊ account (giống panel /ads). */
function labelAd(
  a: { spend: number; linkClicks: number; crmLeads: number; cvr: number | null; roas: number | null },
  bench: { medCvr: number; medRoas: number; medSpend: number },
): AgentLabel {
  if (a.linkClicks < 50 || a.crmLeads < 3) return "insufficient"; // guard đủ data
  const cvr = a.cvr ?? 0;
  const roas = a.roas ?? 0;
  if (a.cvr != null && cvr < bench.medCvr * 0.5 && a.spend >= bench.medSpend)
    return "cut"; // 🔴 CVR đáy + spend lớn
  if (a.roas != null && roas >= bench.medRoas && cvr >= bench.medCvr)
    return "scale"; // 🟢 ROAS & CVR ≥ TB
  return "hold";
}

/** Tầng lỗi (pixel/content/landing) — bằng chứng số cho reason. Target cần breakdown
 *  riêng (nhiều call) → agent KHÔNG fetch trong cron; xem chi tiết ở panel /ads. */
function diagnose(
  a: { ctr: number; leadPixel: number; crmLeads: number; cvr: number | null; label: AgentLabel },
  medCvr: number,
  systemic: boolean,
): { layer: string; note: string }[] {
  const layers: { layer: string; note: string }[] = [];
  const cvr = a.cvr ?? 0;
  if (a.leadPixel >= 3 && (a.crmLeads === 0 || a.leadPixel >= a.crmLeads * 2))
    layers.push({
      layer: "PIXEL",
      note: `Pixel ${a.leadPixel} vs CRM ${a.crmLeads} → fire lỏng, sửa gốc trước`,
    });
  if (a.label === "insufficient") return layers;
  if (a.ctr >= 1.5 && a.cvr != null && cvr < medCvr)
    layers.push({ layer: "CONTENT", note: `CTR ${a.ctr.toFixed(1)}% cao + CVR thấp → hút click sai` });
  else if (a.ctr > 0 && a.ctr < 0.7)
    layers.push({ layer: "CONTENT", note: `CTR ${a.ctr.toFixed(1)}% thấp → creative yếu` });
  if (systemic && a.ctr >= 1 && a.cvr != null && cvr < medCvr * 0.7)
    layers.push({ layer: "LANDING", note: `CVR thấp đồng loạt → nghi landing/pixel` });
  return layers;
}

/** Lấy ad đã chấm điểm cho 1 project (HCMAB/KBHC), khớp CRM lead thật theo ad_id. */
async function getScoredAds(
  projectId: number,
  adAccountId: string,
  token: string,
  since: string,
  until: string,
  prefixes: string[],
): Promise<ScoredAd[]> {
  const acct = normalizeAdAccountId(adAccountId);
  const at = `access_token=${encodeURIComponent(token)}`;
  const tr = encodeURIComponent(JSON.stringify({ since, until }));

  // camp của shop theo prefix
  const camps = await fbGetAll(`${GRAPH}/${acct}/campaigns?fields=id,name&limit=500&${at}`);
  const myIds = camps
    .filter((c) => prefixes.some((p) => String(c.name ?? "").startsWith(p)))
    .map((c) => String(c.id ?? ""));
  if (!myIds.length) return [];
  const filter = `&filtering=${encodeURIComponent(JSON.stringify([{ field: "campaign.id", operator: "IN", value: myIds }]))}`;

  const adRows = await fbGetAll(
    `${GRAPH}/${acct}/insights?level=ad&fields=campaign_id,campaign_name,adset_id,ad_id,ad_name,spend,ctr,inline_link_clicks,actions&time_range=${tr}&limit=500${filter}&${at}`,
  );
  const statusRows = await fbGetAll(`${GRAPH}/${acct}/ads?fields=id,status&limit=500&${at}`);
  const statusMap = new Map(statusRows.map((s) => [String(s.id), String(s.status)]));

  // CRM lead thật theo ad_id (webhook, loại import, cohort created trong cửa sổ)
  const adIdExpr = sql<string>`${leads.sourceMeta}->>'ad_id'`;
  const closed = sql`${leads.status} in ('chot','len_don')`;
  const notImported = sql`not (${leads.sourceMeta} ? 'imported')`;
  const crm = await db
    .select({
      k: adIdExpr,
      leads: sql<number>`count(*)::int`,
      revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})) filter (where ${closed}), 0)::bigint`,
    })
    .from(leads)
    .where(
      and(
        notImported,
        gte(leads.createdAt, new Date(`${since}T00:00:00+07:00`)),
        lte(leads.createdAt, new Date(`${until}T23:59:59.999+07:00`)),
      ),
    )
    .groupBy(adIdExpr);
  const crmByAd = new Map(crm.map((r) => [r.k ?? "", { leads: Number(r.leads), revenue: Number(r.revenue) }]));

  const pre: ScoredAd[] = adRows.map((row) => {
    const adId = String(row.ad_id ?? "");
    const c = crmByAd.get(adId) ?? { leads: 0, revenue: 0 };
    const spend = num(row.spend);
    const linkClicks = num(row.inline_link_clicks);
    return {
      adId,
      adName: String(row.ad_name ?? ""),
      adsetId: String(row.adset_id ?? ""),
      campaignName: String(row.campaign_name ?? ""),
      status: statusMap.get(adId) ?? "?",
      spend,
      ctr: num(row.ctr),
      linkClicks,
      leadPixel: leadFromActions(row.actions),
      crmLeads: c.leads,
      crmRevenue: c.revenue,
      cvr: linkClicks > 0 ? c.leads / linkClicks : null,
      cpl: c.leads > 0 && spend > 0 ? spend / c.leads : null,
      roas: spend > 0 && c.revenue > 0 ? c.revenue / spend : null,
      label: "hold",
    };
  });
  const elig = pre.filter((a) => a.linkClicks >= 50 && a.crmLeads >= 3);
  const bench = {
    medCvr: median(elig.map((a) => a.cvr ?? 0)),
    medRoas: median(elig.map((a) => a.roas ?? 0)),
    medSpend: median(pre.map((a) => a.spend)),
  };
  return pre.map((a) => ({ ...a, label: labelAd(a, bench) }));
}

export type AgentDecisionRow = {
  projectId: number;
  adId: string;
  adName: string;
  adsetId: string;
  campaignName: string;
  action: "pause" | "scale" | "none";
  reason: string;
  layers: { layer: string; note: string }[];
  metrics: Record<string, number | string | null>;
};

type Cfg = {
  scalePct: number;
  scaleCooldownHours: number;
  minClicks: number;
  minLeads: number;
  dailySpendCap: number | null;
  prefixes: string;
};

/** RULE ENGINE — quyết định bằng SỐ CỨNG (không LLM). */
function decideActions(
  ads: ScoredAd[],
  cfg: Cfg,
  projectId: number,
  recentScaleAdIds: Set<string>,
  todaySpend: number,
): AgentDecisionRow[] {
  const medCvr = median(
    ads.filter((a) => a.linkClicks >= cfg.minClicks && a.crmLeads >= cfg.minLeads).map((a) => a.cvr ?? 0),
  );
  const systemic = (() => {
    const elig = ads.filter((a) => a.linkClicks >= cfg.minClicks && a.crmLeads >= cfg.minLeads);
    if (elig.length < 3) return false;
    return elig.filter((a) => (a.cvr ?? 0) < medCvr * 0.5).length / elig.length >= 0.5;
  })();
  const capExceeded = cfg.dailySpendCap != null && todaySpend >= cfg.dailySpendCap;

  const out: AgentDecisionRow[] = [];
  for (const a of ads) {
    const layers = diagnose(a, medCvr, systemic);
    const metrics = {
      spend: Math.round(a.spend),
      ctr: a.ctr,
      linkClicks: a.linkClicks,
      leadPixel: a.leadPixel,
      crmLeads: a.crmLeads,
      cvr: a.cvr,
      cpl: a.cpl,
      roas: a.roas,
      label: a.label,
      status: a.status,
    };
    let action: "pause" | "scale" | "none" = "none";
    let reason = "";

    if (a.linkClicks < cfg.minClicks || a.crmLeads < cfg.minLeads) {
      reason = `Chưa đủ data (${a.linkClicks} click, ${a.crmLeads} lead < ngưỡng ${cfg.minClicks}/${cfg.minLeads}) → không hành động.`;
    } else if (a.label === "cut" && a.status === "ACTIVE") {
      action = "pause";
      reason = `🔴 CVR ${(((a.cvr ?? 0) * 100)).toFixed(1)}% đáy + spend ${Math.round(a.spend).toLocaleString("vi-VN")}₫ lớn + đủ volume → TẮT.`;
    } else if (a.label === "scale" && a.status === "ACTIVE") {
      if (recentScaleAdIds.has(a.adId)) {
        reason = `🟢 đủ điều kiện scale nhưng ĐANG COOLDOWN (đã scale trong ${cfg.scaleCooldownHours}h) → chờ Meta học lại.`;
      } else if (capExceeded) {
        reason = `🟢 đủ điều kiện scale nhưng spend hôm nay ${Math.round(todaySpend).toLocaleString("vi-VN")}₫ ≥ trần ${cfg.dailySpendCap?.toLocaleString("vi-VN")}₫ → DỪNG scale.`;
      } else {
        action = "scale";
        reason = `🟢 ROAS ${(a.roas ?? 0).toFixed(1)} & CVR ${(((a.cvr ?? 0) * 100)).toFixed(1)}% ≥ TB → SCALE +${cfg.scalePct}% budget.`;
      }
    } else {
      reason = `🟡 quanh TB → giữ.`;
    }

    out.push({
      projectId,
      adId: a.adId,
      adName: a.adName,
      adsetId: a.adsetId,
      campaignName: a.campaignName,
      action,
      reason,
      layers,
      metrics,
    });
  }
  return out;
}

/** CHẠY AGENT 1 lượt (mọi project có ad config). SHADOW: chỉ ghi agent_decisions, KHÔNG Meta. */
export async function runAgent(): Promise<{
  ok: boolean;
  skipped?: string;
  shadow: boolean;
  logged: number;
  summary: { pause: number; scale: number; none: number };
}> {
  const cfg = (await db.query.agentConfig.findFirst()) ?? null;
  const c: Cfg & { enabled: boolean; shadow: boolean; runEveryMinutes: number } = {
    enabled: cfg?.enabled ?? true,
    shadow: cfg?.shadow ?? true,
    scalePct: cfg?.scalePct ?? 30,
    scaleCooldownHours: cfg?.scaleCooldownHours ?? 24,
    minClicks: cfg?.minClicks ?? 50,
    minLeads: cfg?.minLeads ?? 3,
    dailySpendCap: cfg?.dailySpendCap ?? null,
    prefixes: cfg?.prefixes ?? "HCMAB,KBHC",
    runEveryMinutes: cfg?.runEveryMinutes ?? 30,
  };
  if (!c.enabled) return { ok: true, skipped: "agent_disabled", shadow: c.shadow, logged: 0, summary: { pause: 0, scale: 0, none: 0 } };

  const prefixes = c.prefixes.split(",").map((s) => s.trim()).filter(Boolean);
  const configs = await db
    .select({ projectId: projectAdConfigs.projectId, adAccountId: projectAdConfigs.fbAdAccountId, cipher: projectAdConfigs.fbTokenCipher })
    .from(projectAdConfigs)
    .where(eq(projectAdConfigs.enabled, true));

  const until = vnDateString();
  // Cửa sổ chấm điểm = 3 ngày gần nhất: đủ data để nhãn (50 click/3 lead) không rơi hết
  // vào "insufficient" như cửa sổ 1 ngày, mà vẫn đủ tươi để phản ứng nhanh.
  const since = vnDateString(new Date(Date.now() - 3 * 86400_000));
  const summary = { pause: 0, scale: 0, none: 0 };
  let logged = 0;

  // dedup account: nhiều project chung 1 ad account → chỉ chạy 1 lần/account.
  const seenAcct = new Set<string>();
  for (const cf of configs) {
    if (!cf.adAccountId || !cf.cipher || seenAcct.has(cf.adAccountId)) continue;
    seenAcct.add(cf.adAccountId);
    let token: string;
    try {
      token = decryptSecret(cf.cipher);
    } catch {
      continue;
    }
    const ads = await getScoredAds(cf.projectId, cf.adAccountId, token, since, until, prefixes);
    if (!ads.length) continue;

    // cooldown: ad đã có quyết định 'scale' trong scaleCooldownHours giờ qua.
    const coolFrom = new Date(Date.now() - c.scaleCooldownHours * 3600_000);
    const recent = await db
      .select({ adId: agentDecisions.adId })
      .from(agentDecisions)
      .where(and(eq(agentDecisions.action, "scale"), gte(agentDecisions.createdAt, coolFrom), inArray(agentDecisions.adId, ads.map((a) => a.adId))));
    const recentScaleAdIds = new Set(recent.map((r) => r.adId));
    const todaySpend = ads.reduce((s, a) => s + a.spend, 0);

    const decisions = decideActions(ads, c, cf.projectId, recentScaleAdIds, todaySpend);
    for (const d of decisions) {
      if (d.action === "pause") summary.pause++;
      else if (d.action === "scale") summary.scale++;
      else summary.none++;
    }
    // Chỉ LOG quyết định CÓ hành động (pause/scale) — 'none' không log để nhật ký gọn
    // (muốn xem hết thì đọc panel; ở đây chỉ ghi việc agent ĐỊNH làm).
    const toLog = decisions.filter((d) => d.action !== "none");
    if (toLog.length) {
      await db.insert(agentDecisions).values(
        toLog.map((d) => ({
          projectId: d.projectId,
          adId: d.adId,
          adName: d.adName,
          adsetId: d.adsetId,
          campaignName: d.campaignName,
          action: d.action,
          reason: d.reason,
          layers: d.layers,
          metrics: d.metrics,
          shadow: c.shadow, // GĐ1: true → CHƯA ghi Meta
          executed: false,
        })),
      );
      logged += toLog.length;
    }
    // GĐ2 (sau khi shadow chuẩn + duyệt): if (!c.shadow) → gọi /api/ads/action từng ad.
  }

  return { ok: true, shadow: c.shadow, logged, summary };
}
