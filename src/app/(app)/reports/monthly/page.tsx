import { and, count, eq, gte, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, resaleOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  formatMoney,
  vnMonthStartAgo,
} from "@/lib/format";
import {
  getProjectStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { BadgeCheck, CalendarRange, Inbox, Percent, Wallet } from "lucide-react";
import { MonthlyLeadsChart, MonthlyRevenueChart } from "@/components/charts";
import { PageHeader } from "@/components/page-header";
import { SectionLabel } from "@/components/section-label";
import { EmptyState } from "@/components/empty-state";
import { StatTile } from "@/components/stat-tile";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata = { title: "Báo cáo tháng · HC CRM" };

const MONTHS = 12;

export default async function MonthlyReportPage({
  searchParams,
}: {
  searchParams: Promise<{ ts?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <p className="text-muted-foreground">Chưa có project nào.</p>;
  }

  const { ts } = await searchParams;
  const telesaleId = Number.isInteger(Number(ts)) && ts ? Number(ts) : null;
  const since = vnMonthStartAgo(MONTHS - 1);

  const tsFilter = telesaleId ? [eq(leads.assignedTo, telesaleId)] : [];
  // Tái mua thuộc RESALE (không thuộc sale) → chỉ hiện khi xem toàn job (không lọc sale).
  const showResale = !telesaleId;

  const [receivedRows, closedRows, resaleRows, telesales] = await Promise.all([
    // Lead NHẬN — theo tháng TẠO lead (created_at = ngày khách đặt/lead vào).
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${leads.createdAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`,
        received: count(),
      })
      .from(leads)
      .where(
        and(eq(leads.projectId, project.id), gte(leads.createdAt, since), ...tsFilter),
      )
      .groupBy(sql`1`),
    // CHỐT + DOANH THU — theo tháng CHỐT (closed_at = ngày chốt, doanh thu ghi nhận).
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${leads.closedAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`,
        closed: count(),
        revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, project.id),
          isNotNull(leads.closedAt),
          gte(leads.closedAt, since),
          ...tsFilter,
        ),
      )
      .groupBy(sql`1`),
    // DOANH THU TÁI MUA — theo tháng CHỐT của đơn tái mua (resale_orders.closed_at)
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${resaleOrders.closedAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`,
        revenue: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .where(
        and(
          eq(resaleOrders.projectId, project.id),
          gte(resaleOrders.closedAt, since),
        ),
      )
      .groupBy(sql`1`),
    getProjectStaff(project.id),
  ]);

  // Lấp đủ 12 tháng kể cả tháng trống
  const months: {
    key: string;
    label: string;
    received: number;
    closed: number;
    revenue: number; // đơn đầu (lead chốt)
    resaleRevenue: number; // tái mua
    total: number; // đơn đầu + tái mua
  }[] = [];
  for (let i = MONTHS - 1; i >= 0; i--) {
    const shifted = new Date(vnMonthStartAgo(i).getTime() + 7 * 3600_000);
    const key = `${shifted.getUTCFullYear()}-${String(
      shifted.getUTCMonth() + 1,
    ).padStart(2, "0")}`;
    const rec = receivedRows.find((r) => r.month === key);
    const cl = closedRows.find((r) => r.month === key);
    const rr = resaleRows.find((r) => r.month === key);
    const revenue = Number(cl?.revenue ?? 0);
    const resaleRevenue = showResale ? Number(rr?.revenue ?? 0) : 0;
    months.push({
      key,
      label: `${key.slice(5, 7)}/${key.slice(2, 4)}`,
      received: rec?.received ?? 0,
      closed: Number(cl?.closed ?? 0),
      revenue,
      resaleRevenue,
      total: revenue + resaleRevenue,
    });
  }

  const totals = months.reduce(
    (a, m) => ({
      received: a.received + m.received,
      closed: a.closed + m.closed,
      revenue: a.revenue + m.revenue,
      resaleRevenue: a.resaleRevenue + m.resaleRevenue,
      total: a.total + m.total,
    }),
    { received: 0, closed: 0, revenue: 0, resaleRevenue: 0, total: 0 },
  );
  const selectedTs = telesales.find((t) => t.id === telesaleId);

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        className="mb-3 lg:flex-none"
        icon={CalendarRange}
        title="Báo cáo hồi quy theo tháng"
        description={
          <>
            {project.name} · 12 tháng gần nhất
            {selectedTs && ` · ${selectedTs.displayName}`} · chốt &amp; doanh thu
            theo tháng CHỐT · lead nhận theo tháng tạo
            {showResale
              ? " · doanh số = đơn đầu + tái mua"
              : " · lọc theo sale: chỉ đơn đầu (tái mua ở Thưởng resale)"}
          </>
        }
        actions={
          <form method="GET" className="flex items-center gap-2">
            <select
              name="ts"
              defaultValue={ts ?? ""}
              className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm outline-none focus-visible:ring-2 pointer-coarse:h-11"
              aria-label="Lọc theo sale"
            >
              <option value="">Mọi sale</option>
              {telesales.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.displayName}
                </option>
              ))}
            </select>
            <Button type="submit" size="sm" className="h-9 pointer-coarse:h-11">
              Lọc
            </Button>
          </form>
        }
      />

      <div className="space-y-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
      {/* KPI tổng 12 tháng */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile
          icon={Inbox}
          label="Lead nhận · 12 tháng"
          value={String(totals.received)}
        />
        <StatTile
          icon={BadgeCheck}
          tone="green"
          label="Đơn chốt"
          value={String(totals.closed)}
        />
        <StatTile
          icon={Percent}
          label="Tỉ lệ chốt"
          value={
            totals.received > 0
              ? `${Math.round((totals.closed / totals.received) * 100)}%`
              : "—"
          }
        />
        <StatTile
          icon={Wallet}
          tone="amber"
          accent
          label="Doanh số · 12 tháng"
          value={formatMoney(showResale ? totals.total : totals.revenue)}
          sub={
            showResale && totals.resaleRevenue > 0
              ? `đơn đầu ${formatMoney(totals.revenue)} · tái mua ${formatMoney(totals.resaleRevenue)}`
              : undefined
          }
        />
      </div>

      {totals.received === 0 && (
        <EmptyState
          icon={Inbox}
          title="Chưa có lead trong 12 tháng gần nhất"
          description="Biểu đồ và bảng sẽ có số khi lead bắt đầu về."
        />
      )}

      <section className="space-y-2">
        <SectionLabel>Biểu đồ</SectionLabel>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
          <CardHeader>
            <CardTitle className="font-heading text-sm">
              Lead nhận vs chốt theo tháng
            </CardTitle>
          </CardHeader>
          <CardContent>
            <MonthlyLeadsChart
              data={months.map((m) => ({
                label: m.label,
                received: m.received,
                closed: m.closed,
              }))}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-sm">
              Doanh số chốt theo tháng (₫)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <MonthlyRevenueChart
              data={months.map((m) => ({
                label: m.label,
                revenue: showResale ? m.total : m.revenue,
              }))}
            />
          </CardContent>
        </Card>
        </div>
      </section>

      <section className="space-y-2">
        <SectionLabel>Chi tiết theo tháng</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
        <Table className={showResale ? "min-w-[720px]" : "min-w-[560px]"}>
          <TableHeader>
            <TableRow>
              <TableHead>Tháng</TableHead>
              <TableHead className="text-right">Lead nhận</TableHead>
              <TableHead className="text-right">Chốt</TableHead>
              <TableHead className="text-right">Tỉ lệ chốt</TableHead>
              <TableHead className="text-right">
                {showResale ? "Đơn đầu" : "Doanh số"}
              </TableHead>
              {showResale && (
                <>
                  <TableHead className="text-right">Tái mua</TableHead>
                  <TableHead className="text-right">Tổng</TableHead>
                </>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {months.map((m) => (
              <TableRow key={m.key}>
                <TableCell className="font-mono">{m.label}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {m.received}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {m.closed}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {m.received > 0
                    ? `${Math.round((m.closed / m.received) * 100)}%`
                    : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(m.revenue)}
                </TableCell>
                {showResale && (
                  <>
                    <TableCell className="text-right tabular-nums">
                      {m.resaleRevenue > 0 ? formatMoney(m.resaleRevenue) : "—"}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatMoney(m.total)}
                    </TableCell>
                  </>
                )}
              </TableRow>
            ))}
            <TableRow className="bg-muted/50 font-semibold">
              <TableCell>Tổng</TableCell>
              <TableCell className="text-right tabular-nums">
                {totals.received}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {totals.closed}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {totals.received > 0
                  ? `${Math.round((totals.closed / totals.received) * 100)}%`
                  : "—"}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatMoney(totals.revenue)}
              </TableCell>
              {showResale && (
                <>
                  <TableCell className="text-right tabular-nums">
                    {formatMoney(totals.resaleRevenue)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatMoney(totals.total)}
                  </TableCell>
                </>
              )}
            </TableRow>
          </TableBody>
        </Table>
        </div>
      </section>
      </div>
    </div>
  );
}
