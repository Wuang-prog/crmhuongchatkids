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

// SKILL CHẨN ĐOÁN TẦNG LỖI — mỗi ad tự soi hỏng ở đâu (theo thứ tự ưu tiên gốc→ngọn):
//  PIXEL (gốc) → CONTENT → TARGET → LANDING. Chỉ dựa SỐ thật (không đoán).
type DiagLayer = { layer: "PIXEL" | "CONTENT" | "TARGET" | "LANDING"; note: string };
function diagnose(
  a: {
    label: AdLabel;
    ctr: number;
    leadPixel: number;
    crmLeads: number;
    cvrLanding: number | null;
  },
  medCvr: number,
  systemicLowCvr: boolean,
  targetSeg: string | null,
): DiagLayer[] {
  const layers: DiagLayer[] = [];
  const cvr = a.cvrLanding ?? 0;
  const cvrPct = (cvr * 100).toFixed(1);
  // 1) PIXEL (GỐC — cảnh báo đầu): Meta đếm nhiều lead nhưng CRM thật ít → tối ưu tín hiệu rác.
  if (a.leadPixel >= 3 && (a.crmLeads === 0 || a.leadPixel >= a.crmLeads * 2)) {
    layers.push({
      layer: "PIXEL",
      note: `Pixel đếm ${a.leadPixel} lead nhưng CRM thật ${a.crmLeads}${a.crmLeads > 0 ? ` (lệch ${(a.leadPixel / a.crmLeads).toFixed(1)}×)` : ""} → Pixel Lead fire LỎNG, Meta tối ưu theo tín hiệu rác. Sửa pixel TRƯỚC.`,
    });
  }
  if (a.label === "insufficient") return layers; // chưa đủ data → chỉ báo pixel nếu có
  // 2) CONTENT: phân biệt hút-click-sai vs creative-yếu.
  if (a.ctr >= 1.5 && a.cvrLanding != null && cvr < medCvr) {
    layers.push({
      layer: "CONTENT",
      note: `CTR ${a.ctr.toFixed(1)}% CAO nhưng CVR ${cvrPct}% thấp → creative hút click SAI / câu view.`,
    });
  } else if (a.ctr > 0 && a.ctr < 0.7) {
    layers.push({
      layer: "CONTENT",
      note: `CTR ${a.ctr.toFixed(1)}% THẤP → creative yếu (ít người bấm).`,
    });
  }
  // 3) TARGET: segment ngốn spend mà lead đáy (từ breakdown chính ad đó).
  if (targetSeg) {
    layers.push({ layer: "TARGET", note: `Target lệch — ${targetSeg}.` });
  }
  // 4) LANDING: CVR thấp ĐỒNG LOẠT mọi ad (systemic) + ad này CTR ổn nhưng CVR thấp → nghi landing.
  if (systemicLowCvr && a.ctr >= 1 && a.cvrLanding != null && cvr < medCvr * 0.7) {
    layers.push({
      layer: "LANDING",
      note: `CVR thấp đồng loạt nhiều ad (CTR ${a.ctr.toFixed(1)}% vẫn ổn) → nghi LANDING/PIXEL toàn hệ, không riêng ad này.`,
    });
  }
  return layers;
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
    const hasScope = granted.has("ads_management");
    // VAI TRÒ GHI THẬT trên ad account (không chỉ scope app): user_tasks = tasks user token
    // được phép trên account. MANAGE/ADVERTISE = ghi được; chỉ ANALYZE = read-only (Analyst).
    const acctInfo = (await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${normalizeAdAccountId(cfg.fbAdAccountId)}?fields=name,user_tasks&access_token=${encodeURIComponent(token)}`,
      { cache: "no-store" },
    )
      .then((r) => r.json())
      .catch(() => null)) as { user_tasks?: string[] } | null;
    const tasks: string[] = acctInfo?.user_tasks ?? [];
    const canManageAccount = tasks.some(
      (t) => t === "MANAGE" || t === "ADVERTISE",
    );
    const canWrite = hasScope && canManageAccount; // GHI được = scope + vai trò account
    return NextResponse.json({
      ok: true,
      checkPerms: true,
      canWrite,
      ads_management: hasScope,
      ads_read: granted.has("ads_read"),
      accountRole: tasks,
      canManageAccount,
      allGranted: [...granted],
      note: canWrite
        ? `GHI ĐƯỢC: scope ads_management + vai trò account [${tasks.join(",")}] (MANAGE/ADVERTISE).`
        : !hasScope
          ? "Thiếu scope ads_management → cấp lại token có scope này."
          : `Có scope NHƯNG vai trò account = [${tasks.join(",") || "read-only (ANALYZE)"}] → cần MANAGE/ADVERTISE trong Business Manager rồi cấp lại token.`,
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
    `${base}/${acct}/campaigns?fields=id,name,effective_status&limit=500&${at}`,
  );

  // ?listCampaigns=1 — liệt kê TOÀN BỘ campaign (chưa lọc prefix) để quyết cách tách HC3DO.
  if (sp.get("listCampaigns") === "1") {
    return NextResponse.json({
      ok: campList.ok,
      listCampaigns: true,
      account: acctRes?.name ?? acct,
      total: campList.ok ? campList.data.length : 0,
      campaigns: campList.ok
        ? campList.data.map((c) => ({
            id: String(c.id ?? ""),
            name: String(c.name ?? ""),
            status: String(c.effective_status ?? ""),
          }))
        : [],
      error: campList.ok ? null : campList.error,
    });
  }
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

  // SYSTEMIC: CVR thấp đồng loạt (≥50% ad đủ data dưới nửa TB) → nghi landing/pixel toàn hệ.
  const eligScored = perAdScored.filter(
    (a) => a.linkClicks >= 50 && a.crmLeads >= 3,
  );
  const systemicLowCvr =
    eligScored.length >= 3 &&
    eligScored.filter((a) => (a.cvrLanding ?? 0) < bench.medCvr * 0.5).length /
      eligScored.length >=
      0.5;

  // TARGET breakdown CHỈ cho ad 🔴 (giới hạn ≤6 → chặn số call Meta). Tìm segment
  // (gender/age) ngốn spend cao mà lead đáy (cost/pixel-lead cao nhất).
  const cutAds = perAdScored.filter((a) => a.label === "cut").slice(0, 6);
  const targetByAd = new Map<string, string>();
  await Promise.all(
    cutAds.map(async (a) => {
      const [g, ag] = await Promise.all([
        whaleBreakdown(a.adId, "gender"),
        whaleBreakdown(a.adId, "age"),
      ]);
      type Seg = { segment: string; spend: number; leadPixel: number };
      const segs: Seg[] = [
        ...((g as { rows?: Seg[] }).rows ?? []),
        ...((ag as { rows?: Seg[] }).rows ?? []),
      ].filter((s) => s.spend > 0);
      if (!segs.length) return;
      const worst = segs
        .slice()
        .sort(
          (x, y) => y.spend / (y.leadPixel + 1) - x.spend / (x.leadPixel + 1),
        )[0];
      if (worst && worst.spend >= a.spend * 0.15) {
        targetByAd.set(
          a.adId,
          `${worst.segment} ngốn ${Math.round(worst.spend).toLocaleString("vi-VN")}₫ · ${worst.leadPixel} pixel-lead`,
        );
      }
    }),
  );

  const perAdDiag = perAdScored.map((a) => ({
    ...a,
    diagnosis: diagnose(
      a,
      bench.medCvr,
      systemicLowCvr,
      targetByAd.get(a.adId) ?? null,
    ),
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
    systemicLowCvr, // CVR thấp đồng loạt → nghi landing/pixel toàn hệ
    perAd: perAdDiag,
    whales,
    breakdowns: { age, gender, region, publisher_platform, platform_position },
    breakdownErrors: errors,
    note:
      "Đã LỌC campaign theo prefix (mặc định HCMAB,KBHC) qua filtering campaign.id — perAd & breakdowns chỉ gồm campaign của shop. " +
      "CRM webhook thật (loại import), cohort created trong cửa sổ, match ad_id/campaign_id global. " +
      "platform_position bỏ actions (leadPixel=null) để tránh lỗi #100. whales = breakdown giới tính/tuổi riêng từng whale.",
  });
}
