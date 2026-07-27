import Link from "next/link";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { AlarmClock, HeartHandshake, Inbox, PhoneCall, PhoneOff } from "lucide-react";
import { db } from "@/db";
import { leadActivities, leads, type Lead } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import { getProjectsForUser, requireRolePage } from "@/lib/scope";
import { hideWholesaleCond } from "@/lib/wholesale";
import {
  formatDateTime,
  formatMoney,
  timeAgo,
  vnDayStart,
  vnEndOfToday,
} from "@/lib/format";
import { AutoRefresh } from "@/components/auto-refresh";
import { STATUS_META, StatusBadge } from "@/lib/status-meta";
import {
  getLeadInteractions,
  type LeadInteraction,
} from "@/lib/lead-interactions";
import { leadCategory, LEAD_CATS, type LeadCat } from "@/lib/lead-category";
import { LeadActivityMeta } from "@/components/lead-activity-meta";
import { LeadQualityBadges } from "@/components/lead-quality-badges";
import { PhoneChip } from "@/components/phone-chip";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import {
  findDuplicateSuspects,
  isValidVnPhone,
  type DupSuspect,
} from "@/lib/lead-quality";
import { ReturningBadge } from "@/app/(app)/queue/queue-client";
import { CallButton } from "@/components/call-button";
import { QuickLeadActions } from "@/components/quick-lead-actions";
import { StarButton } from "@/components/star-button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { orderNeedCall, type CallListKey } from "@/lib/call-queue";
import { LeadFilter } from "./lead-filter";
import { CareTab, type CareLead } from "./care-tab";

export const metadata = { title: "Lead của tôi · HC CRM" };

function LeadCard({
  lead,
  due,
  interaction,
  invalidPhone,
  dupOf,
  from,
  order,
  cat,
}: {
  lead: Lead;
  due?: boolean;
  interaction?: LeadInteraction;
  invalidPhone?: boolean;
  dupOf?: DupSuspect | null;
  /** Hàng gọi đang đứng — để trang chi tiết có nút Trước/Tiếp (mục 18+20). */
  from?: CallListKey;
  /** Số thứ tự trong hàng gọi (1-based) — sale gọi lần lượt 1→2→3… */
  order?: number;
  /** Nhóm tiến độ tư vấn (mục 19) — dùng cho thẻ lọc. */
  cat?: LeadCat;
}) {
  const returning = Boolean(
    (lead.sourceMeta as Record<string, unknown> | null)?.returning,
  );
  return (
    <div
      // MỤC 19 — nhóm tiến độ tư vấn, để thẻ lọc ẩn/hiện bằng CSS.
      data-cat={cat}
      className="bg-card border-border hover:border-primary/40 hc-lift flex h-full items-center gap-3 rounded-lg border p-3 shadow-xs transition-colors"
      style={{
        borderLeftColor: `var(${STATUS_META[lead.status].cssVar})`,
        borderLeftWidth: 3,
      }}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">
      <Link
        href={from ? `/lead/${lead.id}?from=${from}` : `/lead/${lead.id}`}
        className="focus-visible:ring-ring/40 min-w-0 rounded-md focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {order !== undefined && (
            <span className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] tabular-nums">
              {order}
            </span>
          )}
          <span className="font-semibold tracking-tight">{lead.name}</span>
          <StatusBadge status={lead.status} />
          {returning && <ReturningBadge />}
        </div>
        <PhoneChip
          phone={lead.phone}
          variant="chip"
          className="mt-1 text-sm"
        />
        <LeadQualityBadges
          invalidPhone={invalidPhone}
          dupOf={dupOf}
          className="mt-0.5"
        />
        <p className="text-muted-foreground mt-0.5 truncate text-sm">
          {lead.product ?? "—"} ·{" "}
          <span className="tabular-nums">{formatMoney(lead.value)}</span>
        </p>
        {due && lead.henLaiAt ? (
          <p className="text-status-hen-lai mt-1 flex items-center gap-1 text-xs font-medium">
            <AlarmClock className="size-3" aria-hidden />
            Hẹn {formatDateTime(lead.henLaiAt)}
          </p>
        ) : (
          <p className="text-muted-foreground/70 mt-1 text-xs">
            Nhận {timeAgo(lead.assignedAt ?? lead.createdAt)}
          </p>
        )}
        <LeadActivityMeta interaction={interaction} leadId={lead.id} />
      </Link>
      {/* Thao tác nhanh — chỉ lead đang xử lý (khỏi mở lead để hẹn lại/ghi chú/bỏ). */}
      {(lead.status === "moi" ||
        lead.status === "dang_goi" ||
        lead.status === "hen_lai") && <QuickLeadActions leadId={lead.id} />}
      </div>
      <div className="flex shrink-0 flex-col items-center gap-1.5 self-start">
        <StarButton leadId={lead.id} starred={lead.starred} />
        <CallButton
          leadId={lead.id}
          phone={lead.phone}
          size="icon"
          className="size-12 rounded-full"
        />
      </div>
    </div>
  );
}

function vnDayStartOf(s?: string): Date | null {
  if (!s) return null;
  const d = new Date(`${s}T00:00:00+07:00`);
  return isNaN(d.getTime()) ? null : d;
}
function vnDayEndOf(s?: string): Date | null {
  if (!s) return null;
  const d = new Date(`${s}T23:59:59.999+07:00`);
  return isNaN(d.getTime()) ? null : d;
}

export default async function MyLeadsPage({
  searchParams,
}: {
  // cq = tìm SĐT/tên trong khách chăm · cdf/cdt = lọc theo NGÀY GIAO SỐ (ngày được chia)
  searchParams: Promise<{ tab?: string; cq?: string; cdf?: string; cdt?: string }>;
}) {
  const user = await requireUser();
  // QL cũng trực tiếp gọi lead (nhận về mình) → dùng chung màn "Lead của tôi" với sale.
  // admin cũng vào được (tránh ngõ cụt nếu admin tự nhận lead).
  requireRolePage(user, ["sale", "resale", "ql", "admin"]);
  const sp = await searchParams;
  const careSearch = (sp.cq ?? "").trim();
  // Lọc theo NGÀY GIAO SỐ (resale_assigned_at) — chị QL chia số theo đợt, CSKH lọc đúng
  // đợt mình vừa nhận (yêu cầu 27/07/2026).
  const careFrom = vnDayStartOf(sp.cdf);
  const careTo = vnDayEndOf(sp.cdt);
  // admin thường không nằm project_members → scope theo mọi project admin thấy được
  // (để lead admin tự nhận vẫn hiện). ql/sale/resale scope theo project mình là member.
  const memberIds =
    user.role === "admin"
      ? (await getProjectsForUser(user)).map((p) => p.id)
      : await getMemberProjectIds(user.id);
  // resale: chỉ chăm sóc, không có lead gọi (assigned_to) → bỏ hẳn query lead gọi.
  const isResale = user.role === "resale";
  const endTodayCare = vnEndOfToday();

  // Chăm sóc: query TÁCH — resale có thể giữ hàng nghìn khách, không load hết 1 lần.
  const careScope = and(
    eq(leads.resaleUserId, user.id),
    inArray(leads.status, ["chot", "len_don"]),
    inArray(leads.projectId, memberIds),
    hideWholesaleCond(user),
  );
  const CARE_LIST_LIMIT = 200; // trang duyệt/kết quả tìm — có "đang xem X/Y" nếu vượt
  const carePhoneLike = careSearch ? `%${careSearch}%` : "";

  const [myLeads, careDueRows, careListRows, careTotalR] =
    memberIds.length > 0
      ? await Promise.all([
          isResale
            ? Promise.resolve([] as Lead[])
            : db.query.leads.findMany({
                where: and(
                  eq(leads.assignedTo, user.id),
                  inArray(leads.projectId, memberIds),
                  hideWholesaleCond(user),
                ),
                // Lead ưu tiên (sao) lên đầu — khớp nav Trước/Tiếp (call-queue).
                orderBy: [desc(leads.starred), desc(leads.updatedAt)],
                limit: 500,
              }),
          // Hôm nay cần chăm — đến hẹn (resaleNextAt <= cuối hôm nay). Ẩn khi đang tìm.
          careSearch || careFrom || careTo
            ? Promise.resolve([] as Lead[])
            : db.query.leads.findMany({
                where: and(careScope, lte(leads.resaleNextAt, endTodayCare)),
                orderBy: asc(leads.resaleNextAt),
                limit: 300,
              }),
          // Danh sách duyệt (gần nhất) HOẶC kết quả tìm SĐT/tên, có thể kèm lọc theo
          // NGÀY GIAO SỐ (resale_assigned_at).
          db.query.leads.findMany({
            where: and(
              careScope,
              careSearch
                ? or(ilike(leads.phone, carePhoneLike), ilike(leads.name, carePhoneLike))
                : undefined,
              careFrom ? gte(leads.resaleAssignedAt, careFrom) : undefined,
              careTo ? lte(leads.resaleAssignedAt, careTo) : undefined,
            ),
            orderBy: desc(leads.closedAt),
            limit: CARE_LIST_LIMIT,
          }),
          db.select({ n: count() }).from(leads).where(careScope),
        ])
      : [[], [], [], [{ n: 0 }]];

  // Ghi chú TAY gần nhất (note/cham_soc) cho card chăm sóc — chị QL cần thấy dòng chăm
  // cuối cùng ngay trên danh sách, không phải mở từng khách.
  const careInteractions = await getLeadInteractions([
    ...new Set([...careDueRows, ...careListRows].map((l) => l.id)),
  ]);

  const toCareLead = (l: Lead): CareLead => ({
    id: l.id,
    name: l.name,
    phone: l.phone,
    status: l.status,
    value: l.value,
    realValue: l.realValue,
    closedAt: l.closedAt?.toISOString() ?? null,
    deliveredAt: l.deliveredAt?.toISOString() ?? null,
    resaleAssignedAt: l.resaleAssignedAt?.toISOString() ?? null,
    resaleNextAt: l.resaleNextAt?.toISOString() ?? null,
    resaleNote: l.resaleNote,
    lastNote: careInteractions.get(l.id)?.lastNote ?? null,
    createdAt: l.createdAt.toISOString(),
  });
  const careDue = careDueRows.map(toCareLead);
  const dueIdSet = new Set(careDue.map((l) => l.id));
  // Danh sách duyệt bỏ những khách đã nằm ở "hôm nay cần chăm" (khỏi lặp).
  const careList = careListRows
    .filter((l) => careSearch || careFrom || careTo || !dueIdSet.has(l.id))
    .map(toCareLead);
  const careTotal = Number(careTotalR[0]?.n ?? 0);

  // BẢNG THÀNH TÍCH HÔM NAY (giờ VN) cho người GỌI (sale/ql/admin) — tự theo dõi tiến độ.
  const dayStart = vnDayStart();
  const [callsTodayR, closedTodayR] =
    !isResale && memberIds.length > 0
      ? await Promise.all([
          db
            .select({ n: count() })
            .from(leadActivities)
            .where(
              and(
                eq(leadActivities.userId, user.id),
                eq(leadActivities.type, "goi"),
                gte(leadActivities.createdAt, dayStart),
              ),
            ),
          db
            .select({
              n: count(),
              rev: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
            })
            .from(leads)
            .where(
              and(
                eq(leads.assignedTo, user.id),
                inArray(leads.projectId, memberIds),
                inArray(leads.status, ["chot", "len_don"]),
                isNotNull(leads.closedAt),
                gte(leads.closedAt, dayStart),
              ),
            ),
        ])
      : [[{ n: 0 }], [{ n: 0, rev: 0 }]];
  const callsToday = Number(callsTodayR[0]?.n ?? 0);
  const closedToday = Number(closedTodayR[0]?.n ?? 0);
  const revToday = Number(closedTodayR[0]?.rev ?? 0);

  // resale: màn chỉ có danh sách khách chăm sóc (tái dùng CareTab của sale).
  if (isResale) {
    return (
      <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
        <PageHeader
          icon={HeartHandshake}
          title="Khách chăm sóc"
          description={`${careTotal.toLocaleString("vi-VN")} khách được giao chăm sóc & up đơn tái mua`}
          className="mb-3 lg:flex-none"
        />
        <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
          <CareTab
            due={careDue}
            list={careList}
            total={careTotal}
            search={careSearch}
            dateFrom={sp.cdf}
            dateTo={sp.cdt}
          />
        </div>
      </div>
    );
  }

  // Hoạt động gần nhất + note mới nhất của lead mình (nhắc lần gọi trước, tránh gọi lặp)
  const myInteractions = await getLeadInteractions(myLeads.map((l) => l.id));
  const myDupMap = findDuplicateSuspects(
    myLeads.map((l) => ({
      id: l.id,
      name: l.name,
      phone: l.phone,
      createdAt: l.createdAt.toISOString(),
    })),
  );

  // Server component chạy mỗi request — lấy giờ hiện tại tại đây là chủ đích
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  // Dùng CHUNG hàm sắp xếp với call-queue (nút Trước/Tiếp ở trang chi tiết) — nếu mỗi
  // nơi tự sort thì thứ tự sẽ lệch và "Tiếp" nhảy sai khách.
  const needCall = orderNeedCall(myLeads, now);
  // MỤC 19 — đếm theo nhóm tiến độ để hiện số trên từng thẻ lọc.
  const catCounts = Object.fromEntries(
    LEAD_CATS.map((c) => [c, 0]),
  ) as Record<LeadCat, number>;
  for (const l of myLeads) {
    catCounts[leadCategory(l.status, myInteractions.get(l.id))] += 1;
  }

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        icon={PhoneCall}
        title="Việc của tôi"
        description={`${needCall.length} cần gọi · ${careTotal.toLocaleString("vi-VN")} khách chăm sóc`}
        className="mb-3 lg:flex-none"
      />

      {/* Thành tích HÔM NAY của mình — tự theo dõi tiến độ. Tự làm mới định kỳ nên lead
          hẹn tới giờ nổi lên (tab Cần gọi) và số liệu cập nhật mà không cần F5. */}
      <AutoRefresh seconds={120} />
      <div className="mb-3 flex flex-wrap gap-2 lg:flex-none">
        <div className="border-border bg-card flex items-center gap-2 rounded-lg border px-3 py-1.5">
          <PhoneCall className="text-primary size-4" aria-hidden />
          <span className="text-muted-foreground text-xs">Hôm nay đã gọi</span>
          <span className="font-semibold tabular-nums">{callsToday}</span>
        </div>
        <div className="border-border bg-card flex items-center gap-2 rounded-lg border px-3 py-1.5">
          <span className="text-status-chot text-xs font-medium">Chốt</span>
          <span className="font-semibold tabular-nums">{closedToday}</span>
        </div>
        <div className="border-border bg-card flex items-center gap-2 rounded-lg border px-3 py-1.5">
          <span className="text-muted-foreground text-xs">Doanh số</span>
          <span className="text-status-chot font-semibold tabular-nums">
            {formatMoney(revToday)}
          </span>
        </div>
      </div>

      {/* defaultValue theo ?tab= để pagination/tìm/ nút "← danh sách" của tab Chăm sóc
          reload vẫn ở đúng tab (trước đây /my?tab=care vẫn mở tab Cần gọi). */}
      <Tabs
        defaultValue={sp.tab === "care" || sp.tab === "all" ? sp.tab : "need"}
        className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col"
      >
        <TabsList className="w-full pointer-coarse:h-11 lg:flex-none">
          <TabsTrigger value="need" className="flex-1">
            Cần gọi ({needCall.length})
          </TabsTrigger>
          <TabsTrigger value="all" className="flex-1">
            Tất cả ({myLeads.length})
          </TabsTrigger>
          <TabsTrigger value="care" className="flex-1">
            Chăm sóc ({careTotal.toLocaleString("vi-VN")})
          </TabsTrigger>
        </TabsList>
        <TabsContent
          value="need"
          className="hc-stagger mt-3 grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))] lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1 lg:content-start"
        >
          {needCall.length === 0 && (
            <EmptyState
              className="col-span-full"
              icon={PhoneOff}
              title="Không còn lead cần gọi"
              description="Lead mới được chia hoặc hẹn tới giờ sẽ hiện ở đây."
            />
          )}
          {needCall.map((l, i) => (
            <LeadCard
              key={l.id}
              lead={l}
              due={l.status === "hen_lai"}
              interaction={myInteractions.get(l.id)}
              invalidPhone={!isValidVnPhone(l.phone)}
              dupOf={myDupMap.get(l.id) ?? null}
              from="my-need"
              order={i + 1}
            />
          ))}
        </TabsContent>
        <TabsContent
          value="all"
          className="mt-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1"
        >
          {myLeads.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title="Chưa có lead nào"
              description="Lead được chia cho bạn sẽ hiện ở đây."
            />
          ) : (
            <LeadFilter counts={catCounts}>
              {myLeads.map((l, i) => (
                <LeadCard
                  key={l.id}
                  lead={l}
                  interaction={myInteractions.get(l.id)}
                  invalidPhone={!isValidVnPhone(l.phone)}
                  dupOf={myDupMap.get(l.id) ?? null}
                  from="my-all"
                  order={i + 1}
                  cat={leadCategory(l.status, myInteractions.get(l.id))}
                />
              ))}
            </LeadFilter>
          )}
        </TabsContent>
        <TabsContent value="care" className="mt-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
          <CareTab
            due={careDue}
            list={careList}
            total={careTotal}
            search={careSearch}
            dateFrom={sp.cdf}
            dateTo={sp.cdt}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
