import { and, count, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  formatMoney,
  formatMoneyCompact,
  vnMonthStartAgo,
} from "@/lib/format";
import {
  getProjectStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { BadgeCheck, Inbox, Percent, Wallet } from "lucide-react";
import { MonthlyLeadsChart, MonthlyRevenueChart } from "@/components/charts";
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

  const conds = [
    eq(leads.projectId, project.id),
    gte(leads.createdAt, since),
    ...(telesaleId ? [eq(leads.assignedTo, telesaleId)] : []),
  ];

  const [rows, telesales] = await Promise.all([
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${leads.createdAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`,
        received: count(),
        closed: sql<number>`count(*) filter (where ${leads.closedAt} is not null)::int`,
        revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})) filter (where ${leads.closedAt} is not null), 0)::bigint`,
      })
      .from(leads)
      .where(and(...conds))
      .groupBy(sql`1`)
      .orderBy(sql`1`),
    getProjectStaff(project.id),
  ]);

  // Lấp đủ 12 tháng kể cả tháng trống
  const months: {
    key: string;
    label: string;
    received: number;
    closed: number;
    revenue: number;
  }[] = [];
  for (let i = MONTHS - 1; i >= 0; i--) {
    const shifted = new Date(vnMonthStartAgo(i).getTime() + 7 * 3600_000);
    const key = `${shifted.getUTCFullYear()}-${String(
      shifted.getUTCMonth() + 1,
    ).padStart(2, "0")}`;
    const found = rows.find((r) => r.month === key);
    months.push({
      key,
      label: `${key.slice(5, 7)}/${key.slice(2, 4)}`,
      received: found?.received ?? 0,
      closed: Number(found?.closed ?? 0),
      revenue: Number(found?.revenue ?? 0),
    });
  }

  const totals = months.reduce(
    (a, m) => ({
      received: a.received + m.received,
      closed: a.closed + m.closed,
      revenue: a.revenue + m.revenue,
    }),
    { received: 0, closed: 0, revenue: 0 },
  );
  const selectedTs = telesales.find((t) => t.id === telesaleId);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-heading text-xl font-semibold">
            Báo cáo hồi quy theo tháng
          </h1>
          <p className="text-muted-foreground mt-0.5 text-sm">
            {project.name} · 12 tháng gần nhất
            {selectedTs && ` · ${selectedTs.displayName}`} · số chốt tính theo
            cohort tháng nhận lead
          </p>
        </div>
        <form method="GET" className="flex items-center gap-2">
          <select
            name="ts"
            defaultValue={ts ?? ""}
            className="border-input bg-background h-9 rounded-md border px-2 text-sm"
            aria-label="Lọc theo sale"
          >
            <option value="">Mọi sale</option>
            {telesales.map((t) => (
              <option key={t.id} value={t.id}>
                {t.displayName}
              </option>
            ))}
          </select>
          <Button type="submit" size="sm">
            Lọc
          </Button>
        </form>
      </div>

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
          value={formatMoneyCompact(totals.revenue)}
        />
      </div>

      {totals.received === 0 && (
        <p className="border-border text-muted-foreground rounded-lg border border-dashed px-6 py-14 text-center text-sm">
          Chưa có lead nào trong 12 tháng gần nhất — biểu đồ và bảng sẽ có số khi
          lead bắt đầu về.
        </p>
      )}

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
              data={months.map((m) => ({ label: m.label, revenue: m.revenue }))}
            />
          </CardContent>
        </Card>
      </div>

      <div className="border-border overflow-x-auto rounded-lg border">
        <Table className="min-w-[560px]">
          <TableHeader>
            <TableRow>
              <TableHead>Tháng</TableHead>
              <TableHead className="text-right">Lead nhận</TableHead>
              <TableHead className="text-right">Chốt</TableHead>
              <TableHead className="text-right">Tỉ lệ chốt</TableHead>
              <TableHead className="text-right">Doanh số</TableHead>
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
                <TableCell className="text-right font-medium tabular-nums">
                  {formatMoney(m.revenue)}
                </TableCell>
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
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
