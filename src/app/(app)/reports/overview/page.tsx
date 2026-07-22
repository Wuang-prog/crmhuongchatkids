import { and, count, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, resaleOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  formatMoney,
  vnDateString,
  vnDayStart,
  vnMonthStart,
} from "@/lib/format";
import { getProjectsForUser, requireRolePage } from "@/lib/scope";
import { identitySolid } from "@/lib/identity-colors";
import {
  BadgeCheck,
  CalendarDays,
  Inbox,
  LayoutDashboard,
  Wallet,
} from "lucide-react";
import { Daily30Chart } from "@/components/charts";
import { PageHeader } from "@/components/page-header";
import { SectionLabel } from "@/components/section-label";
import { ProjectDot } from "@/components/project-badge";
import { StatTile } from "@/components/stat-tile";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "Tổng quan job · HC CRM" };

function Stat({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div>
      <p className="text-muted-foreground font-mono text-[10px] tracking-[0.06em] uppercase">
        {label}
      </p>
      <p
        className={
          "mt-0.5 text-lg font-semibold tabular-nums" +
          (accent ? " text-accent-warm" : "")
        }
      >
        {value}
      </p>
      {sub && <p className="text-muted-foreground mt-0.5 text-[11px]">{sub}</p>}
    </div>
  );
}

export default async function OverviewPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const projects = await getProjectsForUser(user);
  if (projects.length === 0) {
    return <p className="text-muted-foreground">Chưa có project nào.</p>;
  }
  const projectIds = projects.map((p) => p.id);
  const dayStart = vnDayStart();
  const monthStart = vnMonthStart();
  const d30 = new Date(dayStart.getTime() - 29 * 86400_000);

  const [today, monthCreated, monthClosed, daily, resaleMonth] =
    await Promise.all([
    db
      .select({ pid: leads.projectId, n: count() })
      .from(leads)
      .where(and(inArray(leads.projectId, projectIds), gte(leads.createdAt, dayStart)))
      .groupBy(leads.projectId),
    db
      .select({ pid: leads.projectId, n: count() })
      .from(leads)
      .where(
        and(inArray(leads.projectId, projectIds), gte(leads.createdAt, monthStart)),
      )
      .groupBy(leads.projectId),
    db
      .select({
        pid: leads.projectId,
        n: count(),
        // coalesce(real_value, value): chốt bỏ trống → lấy value gốc (khớp CAPI)
        revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(
        and(
          inArray(leads.projectId, projectIds),
          isNotNull(leads.closedAt),
          gte(leads.closedAt, monthStart),
        ),
      )
      .groupBy(leads.projectId),
    db
      .select({
        pid: leads.projectId,
        day: sql<string>`to_char(date_trunc('day', ${leads.createdAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')`,
        n: count(),
      })
      .from(leads)
      .where(and(inArray(leads.projectId, projectIds), gte(leads.createdAt, d30)))
      .groupBy(leads.projectId, sql`2`),
    // Doanh thu ĐƠN TÁI MUA tháng này theo project (resale_orders.closed_at)
    db
      .select({
        pid: resaleOrders.projectId,
        revenue: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .where(
        and(
          inArray(resaleOrders.projectId, projectIds),
          gte(resaleOrders.closedAt, monthStart),
        ),
      )
      .groupBy(resaleOrders.projectId),
  ]);
  const resaleByPid = new Map(
    resaleMonth.map((r) => [r.pid, Number(r.revenue)]),
  );

  const stat = (arr: { pid: number; n: number }[], pid: number) =>
    arr.find((r) => r.pid === pid)?.n ?? 0;

  // 30 ngày liên tục (kể cả ngày 0 lead), series theo project — thứ tự cố định
  const chartProjects = projects.slice(0, 5);
  const days: Record<string, number | string>[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(dayStart.getTime() - i * 86400_000);
    const key = vnDateString(d);
    const row: Record<string, number | string> = {
      label: `${key.slice(8, 10)}/${key.slice(5, 7)}`,
    };
    for (const p of chartProjects) {
      row[`p${p.id}`] =
        daily.find((r) => r.pid === p.id && r.day === key)?.n ?? 0;
    }
    days.push(row);
  }

  const totalToday = today.reduce((s, r) => s + r.n, 0);
  const totalCreated = monthCreated.reduce((s, r) => s + r.n, 0);
  const totalClosed = monthClosed.reduce((s, r) => s + Number(r.n), 0);
  const firstRevenue = monthClosed.reduce(
    (s, r) => s + Number(r.revenue ?? 0),
    0,
  );
  const resaleRevenue = resaleMonth.reduce(
    (s, r) => s + Number(r.revenue ?? 0),
    0,
  );
  const totalRevenue = firstRevenue + resaleRevenue; // đơn đầu + tái mua (C1)
  const closeRate =
    totalCreated > 0 ? Math.round((totalClosed / totalCreated) * 100) : 0;

  return (
    <div className="space-y-4 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={LayoutDashboard}
        title="Tổng quan mọi job"
        description={`${projects.length} project · doanh số tháng = đơn đầu (lead chốt) + tái mua, theo ngày chốt`}
      />

      {/* Hàng KPI tổng — dày, đủ bề ngang (thay 1 card lẻ) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile
          icon={CalendarDays}
          label="Lead hôm nay"
          value={String(totalToday)}
        />
        <StatTile
          icon={Inbox}
          label="Lead tháng này"
          value={String(totalCreated)}
        />
        <StatTile
          icon={BadgeCheck}
          tone="green"
          label="Đơn chốt tháng"
          value={String(totalClosed)}
          sub={totalCreated > 0 ? `tỉ lệ chốt ${closeRate}%` : undefined}
        />
        <StatTile
          icon={Wallet}
          tone="amber"
          accent
          label="Doanh số tháng"
          value={formatMoney(totalRevenue)}
          sub={
            resaleRevenue > 0
              ? `đơn đầu ${formatMoney(firstRevenue)} · tái mua ${formatMoney(resaleRevenue)}`
              : undefined
          }
        />
      </div>

      {projects.length > 1 && (
        <section className="space-y-2">
          <SectionLabel>Theo từng job</SectionLabel>
          <div className="hc-stagger grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
          {projects.map((p) => {
          const created = stat(monthCreated, p.id);
          const closedRow = monthClosed.find((r) => r.pid === p.id);
          const closed = closedRow?.n ?? 0;
          const firstRev = Number(closedRow?.revenue ?? 0);
          const resaleRev = resaleByPid.get(p.id) ?? 0;
          const revenue = firstRev + resaleRev;
          return (
            <Card
              key={p.id}
              className="hc-lift"
              style={{
                borderLeftColor: identitySolid(String(p.id)),
                borderLeftWidth: 3,
              }}
            >
              <CardHeader>
                <CardTitle className="font-heading flex items-baseline justify-between gap-2 text-base">
                  <span className="flex items-center gap-2">
                    <ProjectDot seed={String(p.id)} />
                    {p.name}
                  </span>
                  <span className="text-muted-foreground font-mono text-xs">
                    /{p.slug}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                <Stat label="Lead hôm nay" value={String(stat(today, p.id))} />
                <Stat label="Lead tháng này" value={String(created)} />
                <Stat
                  label="Chốt tháng này"
                  value={
                    created > 0
                      ? `${closed} (${Math.round((closed / created) * 100)}%)`
                      : String(closed)
                  }
                />
                <Stat
                  label="Doanh số tháng"
                  value={formatMoney(revenue)}
                  sub={
                    resaleRev > 0
                      ? `tái mua ${formatMoney(resaleRev)}`
                      : undefined
                  }
                  accent
                />
              </CardContent>
            </Card>
          );
        })}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <SectionLabel>Xu hướng lead về</SectionLabel>
        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-sm">
              Lead về theo ngày · 30 ngày gần nhất
              {projects.length > 5 &&
                ` (hiển thị 5 project đầu / ${projects.length})`}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {daily.length === 0 ? (
              <p className="text-muted-foreground py-12 text-center text-sm">
                Chưa có lead nào trong 30 ngày gần nhất.
              </p>
            ) : (
              <Daily30Chart
                data={days}
                series={chartProjects.map((p) => ({
                  key: `p${p.id}`,
                  name: p.name,
                }))}
              />
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
