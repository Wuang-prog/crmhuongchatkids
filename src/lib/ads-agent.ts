import "server-only";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  agentDecisions,
  leads,
  projectAdConfigs,
} from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { normalizeAdAccountId } from "@/lib/meta-ads";
import { executeAdAction } from "@/lib/ads-action";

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
  ageHours: number | null; // tuổi ad (từ created_time) — guard chống giết ad non
  sinceDate: string | null; // date_start của ad (đo TOÀN ĐỜI từ ngày này → nay)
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

/** Lấy ad đã chấm điểm cho 1 project (HCMAB/KBHC), đo TOÀN ĐỜI camp (date_preset=maximum).
 *  Khớp CRM lead thật theo ad_id — ALL-TIME (ad_id là khóa DUY NHẤT của Meta → toàn bộ lead
 *  của ad này = trọn đời ad; không cần chặn cửa sổ ngày). ROAS/CPL/CVR chín & ổn định hơn. */
async function getScoredAds(
  projectId: number,
  adAccountId: string,
  token: string,
  prefixes: string[],
): Promise<ScoredAd[]> {
  const acct = normalizeAdAccountId(adAccountId);
  const at = `access_token=${encodeURIComponent(token)}`;

  // camp của shop theo prefix
  const camps = await fbGetAll(`${GRAPH}/${acct}/campaigns?fields=id,name&limit=500&${at}`);
  const myIds = camps
    .filter((c) => prefixes.some((p) => String(c.name ?? "").startsWith(p)))
    .map((c) => String(c.id ?? ""));
  if (!myIds.length) return [];
  const filter = `&filtering=${encodeURIComponent(JSON.stringify([{ field: "campaign.id", operator: "IN", value: myIds }]))}`;

  // LIFETIME: date_preset=maximum → mỗi ad row có date_start (bắt đầu chạy) → date_stop (nay).
  const adRows = await fbGetAll(
    `${GRAPH}/${acct}/insights?level=ad&fields=campaign_id,campaign_name,adset_id,ad_id,ad_name,spend,ctr,inline_link_clicks,actions,date_start,date_stop&date_preset=maximum&limit=500${filter}&${at}`,
  );
  const statusRows = await fbGetAll(`${GRAPH}/${acct}/ads?fields=id,status,created_time&limit=500&${at}`);
  const statusMap = new Map(statusRows.map((s) => [String(s.id), String(s.status)]));
  const createdMap = new Map(
    statusRows.map((s) => [String(s.id), s.created_time ? String(s.created_time) : null]),
  );

  // CRM lead thật theo ad_id — ALL-TIME (khớp trọn đời ad), loại import.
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
    .where(notImported)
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
      ageHours: (() => {
        const ct = createdMap.get(adId);
        if (!ct) return null;
        const t = new Date(ct).getTime();
        return isNaN(t) ? null : (Date.now() - t) / 3600_000;
      })(),
      sinceDate: row.date_start ? String(row.date_start) : null,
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
  action: "pause" | "scale" | "activate" | "none";
  reason: string;
  layers: { layer: string; note: string }[];
  metrics: Record<string, number | string | null>;
  llmSuggestion?: string | null; // đề xuất fix (số thật, LLM soạn) — gắn sau, GĐ shadow
};

type Cfg = {
  scalePct: number;
  scaleCooldownHours: number;
  minClicks: number;
  minLeads: number;
  dailySpendCap: number | null;
  prefixes: string;
  roasTarget: number;
  roasFloor: number;
  cplTarget: number;
  minAgeHours: number;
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
  const medSpend = median(ads.map((a) => a.spend));
  const capExceeded = cfg.dailySpendCap != null && todaySpend >= cfg.dailySpendCap;
  const fmt = (n: number) => Math.round(n).toLocaleString("vi-VN");
  const pct = (v: number | null) => ((v ?? 0) * 100).toFixed(1);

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
      ageHours: a.ageHours != null ? Math.round(a.ageHours) : null,
      since: a.sinceDate, // đo từ ngày này (toàn đời)
      label: a.label,
      status: a.status,
      scalePct: cfg.scalePct,
    };
    const roas = a.roas ?? 0;
    const cpl = a.cpl;
    // MỤC TIÊU tuyệt đối: ROAS > roasTarget VÀ CPL < cplTarget (cả 2 cần có số).
    const targetMet = a.roas != null && roas > cfg.roasTarget && cpl != null && cpl < cfg.cplTarget;
    const badMet = a.roas != null && roas < cfg.roasFloor && cpl != null && cpl > cfg.cplTarget;

    let action: "pause" | "scale" | "activate" | "none" = "none";
    let reason = "";

    if (a.linkClicks < cfg.minClicks || a.crmLeads < cfg.minLeads) {
      reason = `Chưa đủ data (${a.linkClicks} click, ${a.crmLeads} lead < ${cfg.minClicks}/${cfg.minLeads}) → không hành động.`;
    } else if (a.ageHours != null && a.ageHours < cfg.minAgeHours) {
      // CHẶN SỐ NON: ad chưa đủ tuổi → ROAS/CPL chưa chín, không pause/scale.
      reason = `Ad mới chạy ${Math.round(a.ageHours)}h < ${cfg.minAgeHours}h → CHƯA quyết (đang gom lead).`;
    } else if (a.status === "PAUSED") {
      if (targetMet) {
        action = "activate";
        reason = `⏸→▶ Ad đang TẮT nhưng ROAS ${roas.toFixed(1)}>${cfg.roasTarget} & CPL ${fmt(cpl!)}₫<${fmt(cfg.cplTarget)}₫ → đề xuất BẬT LẠI.`;
      } else {
        reason = `PAUSED, chỉ số chưa đạt (ROAS ${roas.toFixed(1)} / CPL ${cpl != null ? fmt(cpl) + "₫" : "—"}) → giữ tắt.`;
      }
    } else if (a.status === "ACTIVE") {
      if ((a.label === "cut" || badMet) && a.spend >= medSpend) {
        // PAUSE: 🔴 CVR đáy (median) HOẶC ROAS<floor & CPL>target — đều cần spend lớn.
        action = "pause";
        reason =
          a.label === "cut"
            ? `🔴 CVR ${pct(a.cvr)}% đáy + spend ${fmt(a.spend)}₫ lớn → TẮT.`
            : `ROAS ${roas.toFixed(1)}<${cfg.roasFloor} & CPL ${fmt(cpl!)}₫>${fmt(cfg.cplTarget)}₫ + spend lớn → TẮT.`;
      } else if (targetMet) {
        if (recentScaleAdIds.has(a.adId))
          reason = `🟢 đạt target nhưng ĐANG COOLDOWN (đã scale trong ${cfg.scaleCooldownHours}h) → chờ Meta học.`;
        else if (capExceeded)
          reason = `🟢 đạt target nhưng spend hôm nay ${fmt(todaySpend)}₫ ≥ trần ${fmt(cfg.dailySpendCap!)}₫ → DỪNG scale.`;
        else {
          action = "scale";
          reason = `🟢 ROAS ${roas.toFixed(1)}>${cfg.roasTarget} & CPL ${fmt(cpl!)}₫<${fmt(cfg.cplTarget)}₫ → SCALE +${cfg.scalePct}%.`;
        }
      } else {
        reason = `Quanh mục tiêu (ROAS ${roas.toFixed(1)} / CPL ${cpl != null ? fmt(cpl) + "₫" : "—"}) → giữ.`;
      }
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

/** Spend HÔM NAY của account (cho trần dailySpendCap — lifetime spend không đo được/ngày). */
async function fetchTodaySpend(acctNorm: string, at: string): Promise<number> {
  const rows = await fbGetAll(
    `${GRAPH}/${acctNorm}/insights?level=account&fields=spend&date_preset=today&${at}`,
  );
  return rows.reduce((s, r) => s + num(r.spend), 0);
}

type Seg = { seg: string; spend: number; clicks: number; leadPixel: number; ctr: number };

/** Breakdown LIFETIME theo age×gender và region cho 1 ad — SỐ THẬT để LLM soạn fix cụ thể.
 *  2 call/ad → chỉ gọi cho ad được gắn cờ (pause/có layer), cap top N ở runAgent (rate limit). */
async function fetchBreakdowns(
  adId: string,
  at: string,
): Promise<{ demo: Seg[]; region: Seg[] }> {
  const f = "spend,inline_link_clicks,actions,ctr";
  const mk = (row: Row, label: string): Seg => ({
    seg: label,
    spend: num(row.spend),
    clicks: num(row.inline_link_clicks),
    leadPixel: leadFromActions(row.actions),
    ctr: num(row.ctr),
  });
  const [demoRows, regionRows] = await Promise.all([
    fbGetAll(`${GRAPH}/${adId}/insights?date_preset=maximum&breakdowns=age,gender&fields=${f}&limit=200&${at}`),
    fbGetAll(`${GRAPH}/${adId}/insights?date_preset=maximum&breakdowns=region&fields=${f}&limit=200&${at}`),
  ]);
  return {
    demo: demoRows.map((r) => mk(r, `${r.age ?? "?"}·${r.gender ?? "?"}`)),
    region: regionRows.map((r) => mk(r, String(r.region ?? "?"))),
  };
}

/** LLM soạn ĐỀ XUẤT FIX ngắn, SỐ THẬT (Groq chính, OpenRouter phụ). KHÔNG quyết định — chỉ
 *  diễn giải để chủ set tay. Thiếu cả 2 key → null (rule vẫn chạy, panel để trống). */
async function draftFix(
  ad: ScoredAd,
  bd: { demo: Seg[]; region: Seg[] },
  layers: { layer: string; note: string }[],
): Promise<string | null> {
  const groq = process.env.GROQ_API_KEY;
  const openrouter = process.env.OPENROUTER_API_KEY;
  if (!groq && !openrouter) return null;

  const total = ad.spend || 1;
  const line = (s: Seg) => {
    const cvr = s.clicks > 0 ? (s.leadPixel / s.clicks) * 100 : 0;
    const cpl = s.leadPixel > 0 ? s.spend / s.leadPixel : 0;
    return `${s.seg}: chi ${Math.round(s.spend).toLocaleString("vi-VN")}₫ (${Math.round((s.spend / total) * 100)}% budget), CTR ${s.ctr.toFixed(1)}%, CVR ${cvr.toFixed(1)}%, CPL ${cpl ? Math.round(cpl).toLocaleString("vi-VN") + "₫" : "—"}`;
  };
  const top = (arr: Seg[]) =>
    [...arr].filter((s) => s.spend > 0).sort((a, b) => b.spend - a.spend).slice(0, 6);

  const context = [
    `Ad "${ad.adName}" (toàn đời): chi ${Math.round(ad.spend).toLocaleString("vi-VN")}₫, CTR ${ad.ctr.toFixed(1)}%, pixel-lead ${ad.leadPixel}, CRM-lead ${ad.crmLeads}, CPL ${ad.cpl ? Math.round(ad.cpl).toLocaleString("vi-VN") + "₫" : "—"}, ROAS ${ad.roas != null ? ad.roas.toFixed(1) : "—"}.`,
    `Tuổi×giới:`,
    ...top(bd.demo).map((s) => "  " + line(s)),
    `Vùng:`,
    ...top(bd.region).map((s) => "  " + line(s)),
    layers.length ? `Tầng nghi lỗi: ${layers.map((l) => l.layer).join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const system =
    "Bạn là chuyên gia tối ưu Facebook Ads. Từ SỐ THẬT dưới đây, viết TỐI ĐA 3 đề xuất, MỖI đề xuất ĐÚNG 1 dòng theo mẫu: [vấn đề + số thật] → [hành động cụ thể]. Chỉ tiếng Việt, KHÔNG câu mở đầu/kết, KHÔNG markdown, KHÔNG văn vẻ. Ví dụ: 'Tuổi 45-54 ngốn 7.2M/CVR 0.3% → thu hẹp còn 25-44'. Nếu số không đủ rõ để kết luận, ghi đúng 1 dòng: 'Chưa đủ tín hiệu breakdown để đề xuất chắc chắn.'";

  const payload = {
    messages: [
      { role: "system", content: system },
      { role: "user", content: context },
    ],
    temperature: 0.2,
    max_tokens: 300,
  };
  async function call(url: string, key: string, model: string): Promise<string | null> {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ ...payload, model }),
    }).catch(() => null);
    if (!res || !res.ok) return null;
    const j = await res.json().catch(() => null);
    const txt = j?.choices?.[0]?.message?.content;
    return typeof txt === "string" && txt.trim() ? txt.trim() : null;
  }
  if (groq) {
    const r = await call("https://api.groq.com/openai/v1/chat/completions", groq, "llama-3.3-70b-versatile");
    if (r) return r;
  }
  if (openrouter) {
    const r = await call("https://openrouter.ai/api/v1/chat/completions", openrouter, "meta-llama/llama-3.3-70b-instruct");
    if (r) return r;
  }
  return null;
}

/** CHẠY AGENT 1 lượt (mọi project có ad config). SHADOW: chỉ ghi agent_decisions, KHÔNG Meta. */
export async function runAgent(): Promise<{
  ok: boolean;
  skipped?: string;
  shadow: boolean;
  logged: number;
  executed: number; // GĐ2: số thao tác ĐÃ ghi Meta thật (shadow=false)
  llmEnabled: boolean;
  llmDrafted: number;
  summary: { pause: number; scale: number; activate: number; none: number };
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
    roasTarget: cfg?.roasTarget ?? 3,
    roasFloor: cfg?.roasFloor ?? 1,
    cplTarget: cfg?.cplTarget ?? 300000,
    minAgeHours: cfg?.minAgeHours ?? 24,
  };
  const llmEnabled = Boolean(process.env.GROQ_API_KEY || process.env.OPENROUTER_API_KEY);
  let llmDrafted = 0;
  let executed = 0;
  if (!c.enabled)
    return { ok: true, skipped: "agent_disabled", shadow: c.shadow, logged: 0, executed, llmEnabled, llmDrafted, summary: { pause: 0, scale: 0, activate: 0, none: 0 } };

  const prefixes = c.prefixes.split(",").map((s) => s.trim()).filter(Boolean);
  const configs = await db
    .select({ projectId: projectAdConfigs.projectId, adAccountId: projectAdConfigs.fbAdAccountId, cipher: projectAdConfigs.fbTokenCipher })
    .from(projectAdConfigs)
    .where(eq(projectAdConfigs.enabled, true));

  const summary = { pause: 0, scale: 0, activate: 0, none: 0 };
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
    const at = `access_token=${encodeURIComponent(token)}`;
    const ads = await getScoredAds(cf.projectId, cf.adAccountId, token, prefixes);
    if (!ads.length) continue;

    // cooldown: ad đã có quyết định 'scale' trong scaleCooldownHours giờ qua.
    const coolFrom = new Date(Date.now() - c.scaleCooldownHours * 3600_000);
    const recent = await db
      .select({ adId: agentDecisions.adId })
      .from(agentDecisions)
      .where(and(eq(agentDecisions.action, "scale"), gte(agentDecisions.createdAt, coolFrom), inArray(agentDecisions.adId, ads.map((a) => a.adId))));
    const recentScaleAdIds = new Set(recent.map((r) => r.adId));
    // Trần spend/NGÀY: lifetime không đo được theo ngày → 1 call spend hôm nay (chỉ khi có set trần).
    const todaySpend = c.dailySpendCap != null ? await fetchTodaySpend(normalizeAdAccountId(cf.adAccountId), at) : 0;

    const decisions = decideActions(ads, c, cf.projectId, recentScaleAdIds, todaySpend);
    for (const d of decisions) {
      if (d.action === "pause") summary.pause++;
      else if (d.action === "scale") summary.scale++;
      else if (d.action === "activate") summary.activate++;
      else summary.none++;
    }
    // Chỉ LOG quyết định CÓ hành động (pause/scale/activate) — 'none' không log cho gọn.
    const toLog = decisions.filter((d) => d.action !== "none");

    // LLM soạn đề xuất fix (số thật từ breakdown) — chỉ ad gắn cờ (pause hoặc có tầng lỗi),
    // cap top 6 theo spend/lượt để né rate limit Meta. Thiếu key → bỏ qua, rule vẫn ghi.
    if (llmEnabled && toLog.length) {
      const byId = new Map(ads.map((a) => [a.adId, a]));
      const cands = toLog
        .filter((d) => d.action === "pause" || (d.layers?.length ?? 0) > 0)
        .sort((a, b) => Number(b.metrics.spend) - Number(a.metrics.spend))
        .slice(0, 6);
      for (const d of cands) {
        const a = byId.get(d.adId);
        if (!a) continue;
        try {
          const bd = await fetchBreakdowns(d.adId, at);
          const s = await draftFix(a, bd, d.layers);
          if (s) {
            d.llmSuggestion = s;
            llmDrafted++;
          }
        } catch {
          /* rate limit / lỗi mạng → bỏ qua ad này, rule vẫn ghi bình thường */
        }
      }
    }

    if (toLog.length) {
      const inserted = await db
        .insert(agentDecisions)
        .values(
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
            llmSuggestion: d.llmSuggestion ?? null,
            shadow: c.shadow, // true = GĐ1 (chưa ghi Meta); false = GĐ2 (ghi thật bên dưới)
            executed: false,
          })),
        )
        .returning({ id: agentDecisions.id });
      logged += toLog.length;

      // ── GĐ2: shadow=false → GHI META THẬT qua lõi chung (đủ 5 guard, actor=agent). ──
      // Từng ad 1; lỗi 1 ad không chặn ad khác. Guard giữ: chỉ ad đã qua rule (min data,
      // tuổi ≥24h, cooldown, prefix HCMAB/KBHC); lõi tự re-check ads_management + prefix.
      if (!c.shadow) {
        for (let i = 0; i < toLog.length; i++) {
          const d = toLog[i];
          const rowId = inserted[i]?.id;
          const factor = d.action === "scale" ? 1 + c.scalePct / 100 : undefined;
          const res = await executeAdAction({
            projectId: d.projectId,
            adId: d.adId,
            action: d.action as "pause" | "scale" | "activate",
            factor,
            actorUserId: null, // AGENT (không phải admin tay)
            actorLabel: "agent",
          });
          if (res.ok) {
            if (rowId)
              await db
                .update(agentDecisions)
                .set({ executed: true, executedAt: new Date() })
                .where(eq(agentDecisions.id, rowId));
            executed++;
          } else if (rowId) {
            // Ghi lý do lỗi vào chính dòng quyết định để soi (executed vẫn false).
            await db
              .update(agentDecisions)
              .set({ reason: `${d.reason} [GĐ2 KHÔNG ghi được: ${res.error}]` })
              .where(eq(agentDecisions.id, rowId));
          }
        }
      }
    }
  }

  return { ok: true, shadow: c.shadow, logged, executed, llmEnabled, llmDrafted, summary };
}
