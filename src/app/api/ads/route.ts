import { NextRequest, NextResponse } from "next/server";
import { and, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, projectAdConfigs } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { decryptSecret } from "@/lib/crypto";
import {
  fetchAdInsights,
  fetchCampaignInsights,
  fetchCampaignList,
  isValidAdPreset,
  resolveTermsToCampaignIds,
  rollupAdsToAdsets,
  type AdPreset,
} from "@/lib/meta-ads";
import {
  CPL_MUC_TIEU,
  CPL_NGUONG_DO,
  MAU_NHO_TOI_THIEU,
  gopCrmTheoKhoa,
  laMauNho,
  sapXepTheoCpl,
  tinhChiSoAds,
} from "@/lib/ads-metrics";
import { presetToVnRange } from "@/lib/format";

// Cache 60s: Meta API tính rate limit, đừng đập mỗi lần đổi tab/preset.
type CacheVal = { at: number; body: unknown };
const cache = new Map<string, CacheVal>();
const TTL = 60_000;

function parseIds(v: string | null): string[] {
  return (v || "").split(",").map((s) => s.trim()).filter(Boolean);
}

export async function GET(req: NextRequest) {
  // Doanh thu CRM + ROAS toàn job → chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
  const { user, error } = await requireApiUser("admin", "ql", "marketing");
  if (error) return error;

  const sp = req.nextUrl.searchParams;
  const projectId = Number(sp.get("project"));
  if (!Number.isInteger(projectId)) return jsonError(400, "project_required");

  // Mọi người trừ admin (QL, Marketing — 01/10/2026) phải là thành viên job đó.
  if (user.role !== "admin") {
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

  // Meta insights — CÙNG khung `range`, CÙNG bộ lọc campaign cho cả 2 cấp:
  //  · level=campaign: giữ nguyên bảng cũ (không đổi số đang chạy).
  //  · level=ad: cấp quyết định thật (cắt/scale) + roll-up ra adset, khỏi call thứ 3.
  const [meta, metaAds] = await Promise.all([
    fetchCampaignInsights(cfg.fbAdAccountId, token, preset, campaignIds, range),
    fetchAdInsights(cfg.fbAdAccountId, token, preset, campaignIds, range),
  ]);
  if (!meta.ok) {
    return NextResponse.json({ ok: false, error: meta.error }, { status: 502 });
  }
  // Cấp ad lỗi KHÔNG giết cả trang (bảng campaign vẫn dùng được) — báo lỗi ra UI.
  const adsError = metaAds.ok ? null : metaAds.error;
  const metaAdMap = metaAds.ok ? metaAds.ads : {};

  // Đối chiếu NỘI BỘ: lead thật + đơn chốt + doanh thu từ DB CRM, gom theo
  // campaign_id (source_meta.campaign_id), cùng khung thời gian VN với Meta.
  const cidExpr = sql<string>`${leads.sourceMeta}->>'campaign_id'`;
  // Cùng khối tracking landing đã lưu sẵn: ad_id + adset_id (36 ad / 20 adset ở prod).
  const adExpr = sql<string>`${leads.sourceMeta}->>'ad_id'`;
  const adsetExpr = sql<string>`${leads.sourceMeta}->>'adset_id'`;
  // ĐẾM CẢ LEAD IMPORT vào CPL/CPA/ROAS. Lead import (từ Google Sheet hệ cũ) CŨNG LÀ
  // lead ADS THẬT do chủ chạy — chỉ khác chỗ ghi (Sheet trước khi có CRM). Ngày lead
  // import = ngày chạy ads (17-19/7) khớp với spend cùng khung → tính vào là ĐÚNG.
  // (Sửa 23/07/2026: trước đây lọc `not imported` làm mẫu số rớt 215→84 → CPL cao ẢO ~2,5×.)
  const baseConds = [eq(leads.projectId, projectId)];
  if (range) {
    baseConds.push(gte(leads.createdAt, new Date(`${range.from}T00:00:00+07:00`)));
    baseConds.push(lte(leads.createdAt, new Date(`${range.to}T23:59:59.999+07:00`)));
  }
  // conds cho LEAD (theo ngày VÀO = created_at) — đo lượng lead ads mang về (gồm import).
  const conds = [...baseConds];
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
  // Per-campaign chốt/doanh thu (ghép spend → CPA/ROAS): ĐẾM CẢ import như crmLeads.
  const closeConds2 = [...closeConds];
  if (campaignIds.length > 0) {
    closeConds2.push(inArray(cidExpr, campaignIds));
  }

  const closedStatuses = sql`status in ('chot','len_don')`;
  // Cấp ad + adset gom trong CÙNG 1 query (group 2 khóa) rồi tách ở JS — 2 query thêm
  // thay vì 4. Bộ lọc/khung thời gian y hệt cấp campaign nên số 3 cấp cộng lại khớp nhau.
  const [leadRows, closeRows, adLeadRows, adCloseRows] = await Promise.all([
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
    // Lead theo ad + adset (theo ngày lead VÀO, như cấp campaign).
    db
      .select({
        ad: adExpr,
        adset: adsetExpr,
        leads: sql<number>`count(*)::int`,
      })
      .from(leads)
      .where(and(...conds))
      .groupBy(adExpr, adsetExpr),
    // Đơn chốt + doanh thu theo ad + adset (theo đúng `basis` đang chọn).
    basis === "created"
      ? db
          .select({
            ad: adExpr,
            adset: adsetExpr,
            closed: sql<number>`count(*) filter (where ${closedStatuses})::int`,
            revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})) filter (where ${closedStatuses}), 0)::bigint`,
          })
          .from(leads)
          .where(and(...conds))
          .groupBy(adExpr, adsetExpr)
      : db
          .select({
            ad: adExpr,
            adset: adsetExpr,
            closed: sql<number>`count(*)::int`,
            revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
          })
          .from(leads)
          .where(and(...closeConds2))
          .groupBy(adExpr, adsetExpr),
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
      // CPL/CPA/tỉ lệ chốt/ROAS THẬT từ lead/đơn CRM (null khi không đủ mẫu số).
      ...tinhChiSoAds({
        spend,
        crmLeads: c.leads,
        crmClosed: c.closed,
        crmRevenue: c.revenue,
      }),
      mauNho: laMauNho(c.leads),
    };
  });

  // Sắp xếp: có chi phí trước (spend giảm dần), rồi tới campaign 0 spend.
  rows.sort((a, b) => b.spend - a.spend || b.crmRevenue - a.crmRevenue);

  // ── CẤP ADSET + AD ─────────────────────────────────────────────────────────
  // Cùng công thức, cùng khung thời gian, cùng bộ lọc campaign với bảng trên — chỉ
  // đổi KHÓA gộp. Đây mới là cấp ra quyết định: 2 ad cùng campaign có thể chênh
  // 40% vs 13% tỉ lệ chốt, trộn chung ở campaign là mù.
  const KHONG_AD = "(không có ad)";
  const KHONG_ADSET = "(không có adset)";

  const crmByAd = gopCrmTheoKhoa(
    [
      ...adLeadRows.map((r) => ({ khoa: r.ad, leads: r.leads })),
      ...adCloseRows.map((r) => ({
        khoa: r.ad,
        closed: r.closed,
        revenue: r.revenue,
      })),
    ],
    KHONG_AD,
  );
  const crmByAdset = gopCrmTheoKhoa(
    [
      ...adLeadRows.map((r) => ({ khoa: r.adset, leads: r.leads })),
      ...adCloseRows.map((r) => ({
        khoa: r.adset,
        closed: r.closed,
        revenue: r.revenue,
      })),
    ],
    KHONG_ADSET,
  );

  const metaAdsetMap = rollupAdsToAdsets(metaAdMap, KHONG_ADSET);
  const RONG = { crmLeads: 0, crmClosed: 0, crmRevenue: 0 };

  const adRows = sapXepTheoCpl(
    [...new Set([...Object.keys(metaAdMap), ...crmByAd.keys()])].map((adId) => {
      const m = metaAdMap[adId];
      const c = crmByAd.get(adId) ?? RONG;
      const spend = m?.spend ?? 0;
      return {
        adId,
        adName: m?.adName || "",
        adsetId: m?.adsetId || "",
        adsetName: m?.adsetName || "",
        campaignId: m?.campaignId || "",
        campaignName: m?.campaignName || "",
        spend,
        impressions: m?.impressions ?? 0,
        clicks: m?.clicks ?? 0,
        leadPixel: m?.leadPixel ?? 0,
        ...c,
        ...tinhChiSoAds({ spend, ...c }),
        mauNho: laMauNho(c.crmLeads),
      };
    }),
  );

  const adsetRows = sapXepTheoCpl(
    [...new Set([...Object.keys(metaAdsetMap), ...crmByAdset.keys()])].map(
      (adsetId) => {
        const m = metaAdsetMap[adsetId];
        const c = crmByAdset.get(adsetId) ?? RONG;
        const spend = m?.spend ?? 0;
        return {
          adsetId,
          adsetName: m?.adsetName || "",
          campaignId: m?.campaignId || "",
          campaignName: m?.campaignName || "",
          spend,
          impressions: m?.impressions ?? 0,
          clicks: m?.clicks ?? 0,
          leadPixel: m?.leadPixel ?? 0,
          ...c,
          ...tinhChiSoAds({ spend, ...c }),
          mauNho: laMauNho(c.crmLeads),
        };
      },
    ),
  );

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
    // Khối MỚI (thêm, không thay `rows`) — client cũ bỏ qua được.
    adsets: adsetRows,
    ads: adRows,
    // Cấp ad gọi Meta riêng: lỗi ở đây chỉ tắt 2 bảng mới, bảng campaign vẫn chạy.
    adsError,
    // Ngưỡng màu/mẫu nhỏ trả kèm để mọi client tô cùng một mốc (nguồn: ads-metrics.ts).
    nguong: {
      cplMucTieu: CPL_MUC_TIEU,
      cplNguongDo: CPL_NGUONG_DO,
      mauNhoToiThieu: MAU_NHO_TOI_THIEU,
    },
    totals: {
      ...totals,
      ...tinhChiSoAds({
        spend: totals.spend,
        crmLeads: totals.crmLeads,
        crmClosed: totals.crmClosed,
        crmRevenue: totals.crmRevenue,
      }),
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
