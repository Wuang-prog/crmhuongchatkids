import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { Coins, Eye, Filter, Inbox, Percent } from "lucide-react";
import { db } from "@/db";
import { leads, pageViews, projectAdConfigs } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { laMauNho } from "@/lib/ads-metrics";
import { decryptSecret } from "@/lib/crypto";
import { formatMoney, resolvePeriod, vnDateString } from "@/lib/format";
import {
  MAU_NHO_LUOT_XEM,
  gopFunnelTheoKhoa,
  laMauNhoLuotXem,
  tinhChiSoFunnel,
  type FunnelDongTho,
} from "@/lib/funnel-metrics";
import { LANDING_ONLY_NOTE, landingOnlyCond } from "@/lib/lead-source";
import {
  fetchAdInsights,
  fetchCampaignInsights,
  type AdInsight,
  type CampaignInsight,
} from "@/lib/meta-ads";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { cn } from "@/lib/utils";
import { canSeeWholesale } from "@/lib/wholesale";
import { PageHeader } from "@/components/page-header";
import { PeriodFilter } from "@/components/period-filter";
import { SectionLabel } from "@/components/section-label";
import { StatTile } from "@/components/stat-tile";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { NoProject } from "@/components/no-project";

export const metadata = { title: "Phễu chuyển đổi landing · Hương Chất Kids - CRM" };

type SP = { period?: string; from?: string; to?: string };

const KHONG_CAMPAIGN = "(không có campaign)";
const KHONG_AD = "(không có ad)";
const KHONG_SLUG = "(không rõ trang)";

// ── Chi tiêu Meta: cache 60s ────────────────────────────────────────────────────
// Cùng lý do với `/api/ads`: Meta API tính rate limit, mà trang báo cáo hay bị F5 liên
// tục lúc đọc số. Cache nằm ở module scope (sống theo process server) — chấp nhận mỗi
// instance một bộ nhớ riêng như mọi cache in-memory khác của dự án.
type ChiTieuMeta = {
  campaigns: Record<string, CampaignInsight>;
  ads: Record<string, AdInsight>;
  error: string | null;
};
const metaCache = new Map<string, { at: number; data: ChiTieuMeta }>();
const META_TTL_MS = 60_000;

async function layChiTieuMeta(
  projectId: number,
  adAccountId: string,
  token: string,
  campaignIds: string[],
  range: { from: string; to: string },
): Promise<ChiTieuMeta> {
  const key = `${projectId}:${range.from}:${range.to}:${campaignIds.join(",")}`;
  const hit = metaCache.get(key);
  if (hit && Date.now() - hit.at < META_TTL_MS) return hit.data;

  // preset chỉ được dùng khi `range` là null — ở đây LUÔN có khung ngày VN chính xác
  // (cùng khung với truy vấn CRM bên dưới) nên giá trị preset không đi tới Meta.
  const [camp, ad] = await Promise.all([
    fetchCampaignInsights(adAccountId, token, "last_30d", campaignIds, range),
    fetchAdInsights(adAccountId, token, "last_30d", campaignIds, range),
  ]);
  const data: ChiTieuMeta = {
    campaigns: camp.ok ? camp.campaigns : {},
    ads: ad.ok ? ad.ads : {},
    // Meta lỗi KHÔNG giết cả trang: bảng vẫn hiện lượt xem/lead/tỉ lệ điền form (phần
    // quan trọng nhất, lấy từ DB), chỉ cột chi tiêu/CPL/CPV là "—" kèm cảnh báo.
    error: !camp.ok ? camp.error : !ad.ok ? ad.error : null,
  };
  metaCache.set(key, { at: Date.now(), data });
  return data;
}

/**
 * Ô TỈ LỆ: mẫu nhỏ thì KHÔNG hiện %, hiện "mẫu nhỏ (n=X)". Một dòng 12 lượt xem hiện
 * "8,3%" cùng cỡ chữ với dòng 1.200 lượt xem là cái bẫy đọc ra kết luận ngược — cùng quy
 * ước với `/ads` và `/reports/speed`.
 */
function OTiLe({
  mau,
  tiLe,
  soLe = 1,
  mauNho,
}: {
  mau: number;
  tiLe: number | null;
  soLe?: number;
  mauNho: boolean;
}) {
  if (mauNho) {
    return (
      <span className="text-muted-foreground text-xs font-normal whitespace-nowrap">
        mẫu nhỏ (n={mau})
      </span>
    );
  }
  if (tiLe === null) return <>—</>;
  return <>{(tiLe * 100).toFixed(soLe).replace(".", ",")}%</>;
}

export default async function FunnelReportPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const user = await requireUser();
  // Doanh thu / đơn TOÀN JOB — chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
  // + Marketing (01/10/2026, chỉ xem — lib/vai-tro.ts).
  requireRolePage(user, ["admin", "ql", "marketing"]);
  const { projects: visibleProjects, project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const sp = await searchParams;
  const { from, to, label } = resolvePeriod(sp.period, sp.from, sp.to);
  const projectIds = visibleProjects.map((p) => p.id);
  const range = { from: vnDateString(from), to: vnDateString(to) };

  // ── Điều kiện chung ───────────────────────────────────────────────────────────
  // Lượt xem: chỉ có landing bắn nên không cần lọc nguồn.
  const pvConds = (ids: number[]) => [
    inArray(pageViews.projectId, ids),
    gte(pageViews.createdAt, from),
    lte(pageViews.createdAt, to),
  ];
  // Lead: CHỈ lead landing (loại đơn khách cũ nhập từ Nhanh — xem lead-source.ts) và
  // theo NGÀY LEAD VỀ, để cùng một nhóm khách với lượt xem trong kỳ.
  const leadConds = (ids: number[]) => [
    inArray(leads.projectId, ids),
    gte(leads.createdAt, from),
    lte(leads.createdAt, to),
    landingOnlyCond(),
    ...(canSeeWholesale(user) ? [] : [eq(leads.wholesale, false)]),
  ];

  // Đơn chốt/doanh thu tính theo COHORT NGÀY VỀ (khác `/ads` mặc định đo theo ngày CHỐT):
  // phễu phải đi cùng một nhóm khách từ đầu tới cuối — lượt xem kỳ này → lead kỳ này →
  // trong số đó bao nhiêu chốt. Trộn đơn của lead cũ chốt hôm nay vào là gãy phễu.
  const daChot = sql`status in ('chot','len_don')`;
  const closedExpr = sql<number>`count(*) filter (where ${daChot})::int`;
  const revenueExpr = sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})) filter (where ${daChot}), 0)::bigint`;

  const cidExpr = sql<string>`${leads.sourceMeta}->>'campaign_id'`;
  const adExpr = sql<string>`${leads.sourceMeta}->>'ad_id'`;
  // SLUG của lead: landing KHÔNG gửi slug rời trong source_meta (và tuyệt đối không đụng
  // luồng gửi lead đang chạy tiền thật để thêm), nên lấy lại từ 2 dữ liệu ĐÃ CÓ:
  //   1) `landing_url` (source_meta) — URL trang lúc khách bấm gửi, dạng
  //      https://…/san-pham/<slug>?fbclid=… → regex lấy đoạn giữa "/san-pham/" và
  //      dấu "/", "?" hoặc "#" đầu tiên.
  //   2) dự phòng: cột `product`, landing ghi theo mẫu "<slug> | <tên gói>". Regex bắt
  //      ĐÚNG khuôn đó (slug thường + gạch ngang, rồi " | ") chứ không cắt bừa phần đầu
  //      chuỗi — lead nạp từ CSV Sheet cũ có `product` là TÊN TIẾNG VIỆT, cắt bừa sẽ đẻ
  //      ra hàng chục "slug" rác làm loãng đúng cái bảng dùng để so 2 landing.
  // Cả 2 landing dùng chung 1 khuôn route nên quy tắc này đúng cho cả HCKIDS lẫn HC3DO.
  const leadSlugExpr = sql<string>`coalesce(
    nullif(substring(${leads.sourceMeta}->>'landing_url' from '/san-pham/([^/?#]+)'), ''),
    nullif(substring(coalesce(${leads.product}, '') from '^([a-z0-9-]+) [|]'), ''),
    ''
  )`;

  const [pvCampaignRows, pvAdRows, leadCampaignRows, leadAdRows, pvSlugRows, leadSlugRows] =
    await Promise.all([
      // Cấp campaign + cấp ad: bám JOB ĐANG CHỌN (giống `/ads`) vì chi tiêu Meta lấy theo
      // cấu hình ads của chính job đó.
      db
        .select({ khoa: pageViews.campaignId, views: sql<number>`count(*)::int` })
        .from(pageViews)
        .where(and(...pvConds([project.id])))
        .groupBy(pageViews.campaignId),
      db
        .select({ khoa: pageViews.adId, views: sql<number>`count(*)::int` })
        .from(pageViews)
        .where(and(...pvConds([project.id])))
        .groupBy(pageViews.adId),
      db
        .select({
          khoa: cidExpr,
          leads: sql<number>`count(*)::int`,
          closed: closedExpr,
          revenue: revenueExpr,
        })
        .from(leads)
        .where(and(...leadConds([project.id])))
        .groupBy(cidExpr),
      db
        .select({
          khoa: adExpr,
          leads: sql<number>`count(*)::int`,
          closed: closedExpr,
          revenue: revenueExpr,
        })
        .from(leads)
        .where(and(...leadConds([project.id])))
        .groupBy(adExpr),
      // Cấp slug + cấp site: GỘP MỌI JOB — đây mới là chỗ so trực tiếp 2 landing.
      db
        .select({
          projectId: pageViews.projectId,
          slug: pageViews.slug,
          views: sql<number>`count(*)::int`,
        })
        .from(pageViews)
        .where(and(...pvConds(projectIds)))
        .groupBy(pageViews.projectId, pageViews.slug),
      db
        .select({
          projectId: leads.projectId,
          slug: leadSlugExpr,
          leads: sql<number>`count(*)::int`,
          closed: closedExpr,
          revenue: revenueExpr,
        })
        .from(leads)
        .where(and(...leadConds(projectIds)))
        .groupBy(leads.projectId, leadSlugExpr),
    ]);

  // ── Chi tiêu Meta của job đang chọn ───────────────────────────────────────────
  const cfg = await db.query.projectAdConfigs.findFirst({
    where: eq(projectAdConfigs.projectId, project.id),
  });
  const adsReady = Boolean(cfg?.enabled && cfg.fbAdAccountId && cfg.fbTokenCipher);
  let meta: ChiTieuMeta = { campaigns: {}, ads: {}, error: null };
  let adsNote: string | null = null;
  if (!adsReady) {
    adsNote =
      "Job này chưa bật ads Meta trong Project & webhook — cột Chi tiêu / CPV / CPL để trống, các cột lượt xem · lead · tỉ lệ điền form vẫn đúng.";
  } else {
    try {
      const token = decryptSecret(cfg!.fbTokenCipher!);
      // Dùng LẠI bộ lọc campaign mặc định của job ("Đang theo dõi" ở Project & webhook):
      // 2 job đang dùng CHUNG một tài khoản ads, không lọc thì campaign của job kia lọt
      // vào bảng với chi tiêu mà 0 lượt xem.
      const campaignIds = (cfg!.campaignIds || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      meta = await layChiTieuMeta(
        project.id,
        cfg!.fbAdAccountId!,
        token,
        campaignIds,
        range,
      );
      if (meta.error) adsNote = `Không lấy được chi tiêu Meta: ${meta.error}`;
    } catch {
      adsNote =
        "Không giải mã được token ads của job này — cột Chi tiêu / CPV / CPL để trống.";
    }
  }

  // ── Gộp số ────────────────────────────────────────────────────────────────────
  const gopCampaign = gopFunnelTheoKhoa(
    [...pvCampaignRows, ...leadCampaignRows] as FunnelDongTho[],
    KHONG_CAMPAIGN,
  );
  const gopAd = gopFunnelTheoKhoa(
    [...pvAdRows, ...leadAdRows] as FunnelDongTho[],
    KHONG_AD,
  );

  const RONG = { views: 0, crmLeads: 0, crmClosed: 0, crmRevenue: 0 };

  const campaignRows = [
    ...new Set([...Object.keys(meta.campaigns), ...gopCampaign.keys()]),
  ]
    .map((id) => {
      const m = meta.campaigns[id];
      const c = gopCampaign.get(id) ?? RONG;
      const spend = m?.spend ?? 0;
      return {
        id,
        ten: m?.campaignName || (id === KHONG_CAMPAIGN ? "" : id),
        spend,
        ...c,
        ...tinhChiSoFunnel({ spend, ...c }),
      };
    })
    // Traffic nhiều nhất lên đầu — đó là dòng đáng sửa trước; hết lượt xem thì so chi tiêu.
    .sort((a, b) => b.views - a.views || b.spend - a.spend);

  const adRows = [...new Set([...Object.keys(meta.ads), ...gopAd.keys()])]
    .map((id) => {
      const m = meta.ads[id];
      const c = gopAd.get(id) ?? RONG;
      const spend = m?.spend ?? 0;
      return {
        id,
        ten: m?.adName || (id === KHONG_AD ? "" : id),
        campaignName: m?.campaignName || "",
        spend,
        ...c,
        ...tinhChiSoFunnel({ spend, ...c }),
      };
    })
    .sort((a, b) => b.views - a.views || b.spend - a.spend);

  // Slug: khóa gộp = "projectId|slug" để cùng một slug ở 2 site KHÔNG bị cộng vào nhau —
  // chính chỗ này là phép so sánh giữa 2 landing (cùng bán váng sữa canxi, cùng ẩn giá).
  const tenJob = new Map(visibleProjects.map((p) => [p.id, p.name]));
  const gopSlug = gopFunnelTheoKhoa(
    [
      ...pvSlugRows.map((r) => ({
        khoa: `${r.projectId}|${r.slug || KHONG_SLUG}`,
        views: r.views,
      })),
      ...leadSlugRows.map((r) => ({
        khoa: `${r.projectId}|${r.slug || KHONG_SLUG}`,
        leads: r.leads,
        closed: r.closed,
        revenue: r.revenue,
      })),
    ],
    `0|${KHONG_SLUG}`,
  );
  const slugRows = [...gopSlug.entries()]
    .map(([khoa, c]) => {
      const [pidStr, ...rest] = khoa.split("|");
      const pid = Number(pidStr);
      return {
        khoa,
        slug: rest.join("|") || KHONG_SLUG,
        jobName: tenJob.get(pid) ?? `#${pid}`,
        ...c,
        ...tinhChiSoFunnel({ spend: 0, ...c }),
      };
    })
    .sort((a, b) => b.views - a.views || b.crmLeads - a.crmLeads);

  const gopJob = gopFunnelTheoKhoa(
    [
      ...pvSlugRows.map((r) => ({ khoa: String(r.projectId), views: r.views })),
      ...leadSlugRows.map((r) => ({
        khoa: String(r.projectId),
        leads: r.leads,
        closed: r.closed,
        revenue: r.revenue,
      })),
    ],
    "0",
  );
  const jobRows = visibleProjects
    .map((p) => {
      const c = gopJob.get(String(p.id)) ?? RONG;
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        ...c,
        ...tinhChiSoFunnel({ spend: 0, ...c }),
      };
    })
    .sort((a, b) => b.views - a.views);

  // Tổng = cộng đúng các dòng đang hiện ở bảng campaign (job đang chọn) → số ở thẻ KPI
  // và số ở bảng luôn khớp nhau.
  const tong = campaignRows.reduce(
    (t, r) => ({
      spend: t.spend + r.spend,
      views: t.views + r.views,
      crmLeads: t.crmLeads + r.crmLeads,
      crmClosed: t.crmClosed + r.crmClosed,
      crmRevenue: t.crmRevenue + r.crmRevenue,
    }),
    { spend: 0, views: 0, crmLeads: 0, crmClosed: 0, crmRevenue: 0 },
  );
  const chiSoTong = tinhChiSoFunnel(tong);
  const tongMauNho = laMauNhoLuotXem(tong.views);

  const nhieuJob = visibleProjects.length > 1;

  return (
    <div className="space-y-4 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={Filter}
        title="Phễu chuyển đổi landing"
        description={`${project.name} · ${label} · lượt xem → lead → đơn chốt`}
        actions={
          <PeriodFilter period={sp.period ?? "month"} from={sp.from} to={sp.to} />
        }
      />

      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Eye} label="Lượt xem landing" count={tong.views} />
        <StatTile icon={Inbox} label="Lead landing" count={tong.crmLeads} />
        <StatTile
          icon={Percent}
          tone={tongMauNho ? "muted" : "green"}
          accent={!tongMauNho}
          label="Tỉ lệ điền form"
          value={
            tongMauNho
              ? `mẫu nhỏ (n=${tong.views})`
              : chiSoTong.tiLeDienForm !== null
                ? `${(chiSoTong.tiLeDienForm * 100).toFixed(1).replace(".", ",")}%`
                : "—"
          }
          sub={`${tong.crmLeads} lead / ${tong.views} lượt xem`}
        />
        <StatTile
          icon={Coins}
          tone="amber"
          label="CPL"
          value={formatMoney(chiSoTong.cpl)}
          sub={`= chi phí mỗi lượt xem ${formatMoney(chiSoTong.cpv)} ÷ tỉ lệ điền form`}
        />
      </div>

      {adsNote && (
        <p className="border-accent-warm/40 bg-accent-warm/5 text-accent-warm rounded-lg border px-3 py-2 text-xs">
          {adsNote}
        </p>
      )}

      <section className="space-y-2">
        <SectionLabel>Theo campaign — {project.name}</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[920px]">
            <TableHeader>
              <TableRow>
                <TableHead>Campaign</TableHead>
                <TableHead className="text-right">Chi tiêu</TableHead>
                <TableHead className="text-right">Lượt xem</TableHead>
                <TableHead className="text-right">Lead</TableHead>
                <TableHead className="text-right">Tỉ lệ điền form</TableHead>
                <TableHead className="text-right">Chi phí / lượt xem</TableHead>
                <TableHead className="text-right">CPL</TableHead>
                <TableHead className="text-right">Đơn chốt</TableHead>
                <TableHead className="text-right">Tỉ lệ chốt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaignRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="text-muted-foreground h-20 text-center">
                    Chưa có lượt xem nào trong kỳ.
                  </TableCell>
                </TableRow>
              )}
              {campaignRows.map((r) => {
                const mauNho = laMauNhoLuotXem(r.views);
                return (
                  <TableRow key={r.id} className={cn("hc-row", mauNho && "opacity-55")}>
                    <TableCell className="max-w-[280px] truncate font-medium">
                      {r.ten || r.id}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.spend > 0 ? formatMoney(r.spend) : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.views}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.crmLeads}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      <OTiLe mau={r.views} tiLe={r.tiLeDienForm} mauNho={mauNho} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(r.cpv)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(r.cpl)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.crmClosed}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <OTiLe
                        mau={r.crmLeads}
                        tiLe={r.tiLeChot}
                        soLe={0}
                        mauNho={laMauNho(r.crmLeads)}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="space-y-2">
        <SectionLabel>Theo ad — {project.name}</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[1000px]">
            <TableHeader>
              <TableRow>
                <TableHead>Ad</TableHead>
                <TableHead>Campaign</TableHead>
                <TableHead className="text-right">Chi tiêu</TableHead>
                <TableHead className="text-right">Lượt xem</TableHead>
                <TableHead className="text-right">Lead</TableHead>
                <TableHead className="text-right">Tỉ lệ điền form</TableHead>
                <TableHead className="text-right">Chi phí / lượt xem</TableHead>
                <TableHead className="text-right">CPL</TableHead>
                <TableHead className="text-right">Đơn chốt</TableHead>
                <TableHead className="text-right">Tỉ lệ chốt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {adRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={10} className="text-muted-foreground h-20 text-center">
                    Chưa có lượt xem nào trong kỳ.
                  </TableCell>
                </TableRow>
              )}
              {adRows.map((r) => {
                const mauNho = laMauNhoLuotXem(r.views);
                return (
                  <TableRow key={r.id} className={cn("hc-row", mauNho && "opacity-55")}>
                    <TableCell className="max-w-[260px] truncate font-medium">
                      {r.ten || r.id}
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-[200px] truncate text-xs">
                      {r.campaignName}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.spend > 0 ? formatMoney(r.spend) : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.views}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.crmLeads}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      <OTiLe mau={r.views} tiLe={r.tiLeDienForm} mauNho={mauNho} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(r.cpv)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(r.cpl)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.crmClosed}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <OTiLe
                        mau={r.crmLeads}
                        tiLe={r.tiLeChot}
                        soLe={0}
                        mauNho={laMauNho(r.crmLeads)}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="space-y-2">
        <SectionLabel>
          Theo trang sản phẩm{nhieuJob ? " (gộp mọi job)" : ""}
        </SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[720px]">
            <TableHeader>
              <TableRow>
                <TableHead>Trang (slug)</TableHead>
                {nhieuJob && <TableHead>Site</TableHead>}
                <TableHead className="text-right">Lượt xem</TableHead>
                <TableHead className="text-right">Lead</TableHead>
                <TableHead className="text-right">Tỉ lệ điền form</TableHead>
                <TableHead className="text-right">Đơn chốt</TableHead>
                <TableHead className="text-right">Tỉ lệ chốt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {slugRows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={nhieuJob ? 7 : 6}
                    className="text-muted-foreground h-20 text-center"
                  >
                    Chưa có lượt xem nào trong kỳ.
                  </TableCell>
                </TableRow>
              )}
              {slugRows.map((r) => {
                const mauNho = laMauNhoLuotXem(r.views);
                return (
                  <TableRow key={r.khoa} className={cn("hc-row", mauNho && "opacity-55")}>
                    <TableCell className="font-mono text-xs font-medium">{r.slug}</TableCell>
                    {nhieuJob && (
                      <TableCell className="text-muted-foreground text-xs">
                        {r.jobName}
                      </TableCell>
                    )}
                    <TableCell className="text-right tabular-nums">{r.views}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.crmLeads}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      <OTiLe mau={r.views} tiLe={r.tiLeDienForm} mauNho={mauNho} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.crmClosed}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <OTiLe
                        mau={r.crmLeads}
                        tiLe={r.tiLeChot}
                        soLe={0}
                        mauNho={laMauNho(r.crmLeads)}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="space-y-2">
        <SectionLabel>Theo site</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[620px]">
            <TableHeader>
              <TableRow>
                <TableHead>Site (job)</TableHead>
                <TableHead className="text-right">Lượt xem</TableHead>
                <TableHead className="text-right">Lead</TableHead>
                <TableHead className="text-right">Tỉ lệ điền form</TableHead>
                <TableHead className="text-right">Đơn chốt</TableHead>
                <TableHead className="text-right">Tỉ lệ chốt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {jobRows.map((r) => {
                const mauNho = laMauNhoLuotXem(r.views);
                return (
                  <TableRow key={r.id} className={cn("hc-row", mauNho && "opacity-55")}>
                    <TableCell className="font-medium">
                      {r.name}
                      <span className="text-muted-foreground ml-1.5 font-mono text-xs">
                        /{r.slug}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.views}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.crmLeads}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      <OTiLe mau={r.views} tiLe={r.tiLeDienForm} mauNho={mauNho} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.crmClosed}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <OTiLe
                        mau={r.crmLeads}
                        tiLe={r.tiLeChot}
                        soLe={0}
                        mauNho={laMauNho(r.crmLeads)}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </section>

      <p className="text-muted-foreground text-xs leading-relaxed">
        <b>Cách đọc:</b> chi phí mỗi lead ={" "}
        <b>chi phí mỗi lượt xem ÷ tỉ lệ điền form</b>. CPL cao mà{" "}
        <i>chi phí / lượt xem</i> cao ⇒ vấn đề nằm ở <b>quảng cáo</b> (tệp, creative, đấu
        giá). CPL cao mà <i>tỉ lệ điền form</i> thấp ⇒ vấn đề nằm ở <b>trang đích</b> —
        đây là chỗ đọc kết quả các thay đổi landing (đổi thứ tự khối, ẩn giá, đổi CTA).{" "}
        <b>Lượt xem</b> đếm 1 lần / khách / trang / ngày (khách F5 10 lần vẫn là 1), nên
        đây là “người vào trang”, không phải số lần tải trang.{" "}
        <b>{LANDING_ONLY_NOTE}</b> Mốc tính là <b>ngày lead VỀ</b> (created_at) trong kỳ —
        đơn chốt cũng đếm theo nhóm lead về trong kỳ (chốt lúc nào cũng tính) để cả phễu
        đi cùng một nhóm khách; khác `/ads` (mặc định đo đơn theo NGÀY CHỐT) nên 2 trang
        có thể lệch cột “Đơn chốt”, đó là chủ ý. Dòng dưới {MAU_NHO_LUOT_XEM} lượt xem bị{" "}
        <b>làm mờ</b> và hiện “mẫu nhỏ (n=X)” thay cho % — vài chục lượt xem không đủ kết
        luận gì; cột <i>Tỉ lệ chốt</i> dùng ngưỡng mẫu nhỏ theo LEAD như `/ads`. Bảng{" "}
        <b>campaign</b> và <b>ad</b> bám <b>job đang chọn</b> ở thanh chuyển job (chi tiêu
        lấy từ cấu hình ads của chính job đó); bảng <b>trang sản phẩm</b> và <b>site</b>{" "}
        gộp {visibleProjects.length} job để so trực tiếp 2 landing. Tỉ lệ điền form{" "}
        <b>vượt 100%</b> nghĩa là đang đếm HỤT lượt xem (khách chặn JS/cookie, hoặc xem
        hôm trước mới điền hôm sau) — số không bị kẹp trần để lỗi đo lộ ra.
      </p>
    </div>
  );
}
