import { NextRequest, NextResponse } from "next/server";
import { and, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, projectAdConfigs } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { decryptSecret } from "@/lib/crypto";
import {
  fetchCampaignInsights,
  fetchCampaignList,
  isValidAdPreset,
  resolveTermsToCampaignIds,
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
  // "terms" = danh sách TỪ KHÓA (tên campaign) HOẶC campaign_id (toàn số) — cách nhau
  // dấu phẩy. Server tự map từ khóa → mọi campaign khớp tên (kể cả camp mới cùng mẫu
  // đặt tên). Nhận cả param cũ `campaign_ids` để không vỡ link/cache cũ.
  const terms = parseIds(sp.get("terms") ?? sp.get("campaign_ids"));
  // basis: đo Đơn chốt/CPA/ROAS/Doanh thu theo ngày CHỐT (mặc định — chủ shop đọc theo
  // ngày) hoặc ngày LEAD VÀO (created-cohort, ROI thuần: lead ads kỳ này chốt bao nhiêu).
  const basis: "close" | "created" =
    sp.get("basis") === "created" ? "created" : "close";

  // Cache theo TERMS (không phải id đã resolve — resolve phụ thuộc danh sách camp sống).
  const cacheKey = `${projectId}:${preset}:${basis}:${terms.slice().sort().join(",")}`;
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

  // Khung ngày VN (dùng CHUNG cho cả Meta lẫn CRM → spend & lead/đơn cùng 1 mốc).
  const range = presetToVnRange(preset);

  // ── MAP TỪ KHÓA → campaign_id ──────────────────────────────────────────────
  // Nếu có term chữ (từ khóa), kéo DANH SÁCH campaign của tài khoản rồi khớp tên
  // (chứa, không dấu). Term toàn số = campaign_id dùng thẳng. Không term = cả tài khoản.
  let campaignIds: string[] = [];
  let matchByTerm: Record<string, number> = {};
  if (terms.length > 0) {
    const hasKeyword = terms.some((t) => !/^\d{5,}$/.test(t.trim()));
    if (hasKeyword) {
      const list = await fetchCampaignList(cfg.fbAdAccountId, token);
      if (!list.ok) {
        return NextResponse.json({ ok: false, error: list.error }, { status: 502 });
      }
      const r = resolveTermsToCampaignIds(terms, list.campaigns);
      campaignIds = r.ids;
      matchByTerm = r.matchByTerm;
    } else {
      campaignIds = terms;
      matchByTerm = Object.fromEntries(terms.map((t) => [t, 1]));
    }
    // Có từ khóa nhưng KHÔNG khớp campaign nào → sentinel để lọc ra RỖNG (không phải
    // "bỏ lọc = hiện tất cả" gây hiểu nhầm là từ khóa khớp mọi thứ).
    if (campaignIds.length === 0) campaignIds = ["__no_match__"];
  }

  // Meta insights (spend / lead pixel theo campaign) — đo đúng khung `range`.
  const meta = await fetchCampaignInsights(
    cfg.fbAdAccountId,
    token,
    preset,
    campaignIds,
    range,
  );
  if (!meta.ok) {
    return NextResponse.json({ ok: false, error: meta.error }, { status: 502 });
  }

  // Đối chiếu NỘI BỘ: lead thật + đơn chốt + doanh thu từ DB CRM, gom theo
  // campaign_id (source_meta.campaign_id), cùng khung thời gian VN với Meta.
  const cidExpr = sql<string>`${leads.sourceMeta}->>'campaign_id'`;
  // Lead ads THẬT = webhook từ landing. Loại lead import CSV (lịch sử — không do spend
  // trong kỳ sinh ra) khỏi CPL/CPA/ROAS, nếu không mẫu số phồng → CPL sai (vd last_7d
  // 189→59). CHỈ áp cho số ghép với spend (per-campaign + totals); card "Doanh thu chốt
  // kỳ" (fullClose, dùng baseConds/closeConds) GIỮ NGUYÊN tổng đơn — tiền thật mọi nguồn.
  const notImported = sql`not (${leads.sourceMeta} ? 'imported')`;
  const baseConds = [eq(leads.projectId, projectId)];
  if (range) {
    baseConds.push(gte(leads.createdAt, new Date(`${range.from}T00:00:00+07:00`)));
    baseConds.push(lte(leads.createdAt, new Date(`${range.to}T23:59:59.999+07:00`)));
  }
  // conds cho LEAD (theo ngày VÀO = created_at) — đo lượng lead ads mang về (webhook thật).
  const conds = [...baseConds, notImported];
  if (campaignIds.length > 0) {
    conds.push(inArray(cidExpr, campaignIds));
  }
  // conds cho CHỐT/DOANH THU (theo ngày CHỐT = closed_at) — đúng cách chủ shop đọc:
  // hôm nay tiêu bao nhiêu ads → CHỐT ra bao nhiêu đơn/tiền TRONG NGÀY (kể cả lead
  // cũ chốt hôm nay). Nhờ vậy Đơn chốt · CPA · ROAS · Doanh thu cùng 1 mốc thời gian.
  const closeConds = [eq(leads.projectId, projectId), isNotNull(leads.closedAt)];
  if (range) {
    closeConds.push(gte(leads.closedAt, new Date(`${range.from}T00:00:00+07:00`)));
    closeConds.push(lte(leads.closedAt, new Date(`${range.to}T23:59:59.999+07:00`)));
  }
  // Per-campaign chốt/doanh thu (ghép spend → CPA/ROAS): loại import như crmLeads.
  const closeConds2 = [...closeConds, notImported];
  if (campaignIds.length > 0) {
    closeConds2.push(inArray(cidExpr, campaignIds));
  }

  const closedStatuses = sql`status in ('chot','len_don')`;
  const [leadRows, closeRows] = await Promise.all([
    db
      .select({ cid: cidExpr, leads: sql<number>`count(*)::int` })
      .from(leads)
      .where(and(...conds))
      .groupBy(cidExpr),
    // basis "close" (mặc định) → gom theo ngày CHỐT (closeConds2).
    // basis "created" → gom theo ngày LEAD VÀO (conds) + lọc trạng thái chốt.
    basis === "created"
      ? db
          .select({
            cid: cidExpr,
            closed: sql<number>`count(*) filter (where ${closedStatuses})::int`,
            revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})) filter (where ${closedStatuses}), 0)::bigint`,
          })
          .from(leads)
          .where(and(...conds))
          .groupBy(cidExpr)
      : db
          .select({
            cid: cidExpr,
            closed: sql<number>`count(*)::int`,
            revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
          })
          .from(leads)
          .where(and(...closeConds2))
          .groupBy(cidExpr),
  ]);

  const crmByCid = new Map<string, { leads: number; closed: number; revenue: number }>();
  const getCid = (k: string) =>
    crmByCid.get(k) ?? { leads: 0, closed: 0, revenue: 0 };
  for (const r of leadRows) {
    const k = r.cid ?? "(không có campaign)";
    crmByCid.set(k, { ...getCid(k), leads: Number(r.leads) });
  }
  for (const r of closeRows) {
    const k = r.cid ?? "(không có campaign)";
    crmByCid.set(k, {
      ...getCid(k),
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

  // DOANH THU card = TOÀN BỘ đơn chốt trong kỳ (không lọc campaign), theo đúng basis
  // đang chọn. totals.crmRevenue/crmClosed = phần "theo dõi" → "ngoài danh sách" = full − theo dõi.
  const [fullClose] =
    basis === "created"
      ? await db
          .select({
            closed: sql<number>`count(*) filter (where ${closedStatuses})::int`,
            revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})) filter (where ${closedStatuses}), 0)::bigint`,
          })
          .from(leads)
          .where(and(...baseConds))
      : await db
          .select({
            closed: sql<number>`count(*)::int`,
            revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
          })
          .from(leads)
          .where(and(...closeConds));

  const body = {
    ok: true,
    preset,
    basis,
    account: { name: meta.accountName, currency: meta.currency },
    // Từ khóa đang theo dõi + số campaign mỗi từ khóa khớp (hiện cho user, hết đoán ID).
    terms,
    matchByTerm,
    matchedCampaigns: campaignIds.filter((id) => id !== "__no_match__").length,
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
      // Doanh thu card = TOÀN BỘ đơn chốt trong kỳ (theo ngày chốt); crmRevenue/
      // crmClosed = phần "theo dõi" → "ngoài danh sách" = full − theo dõi.
      fullRevenue: Number(fullClose.revenue),
      fullClosed: Number(fullClose.closed),
    },
    cached: false,
  };
  cache.set(cacheKey, { at: Date.now(), body });
  return NextResponse.json(body);
}
