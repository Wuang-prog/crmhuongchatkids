import { and, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { Download, Repeat2 } from "lucide-react";
import { db } from "@/db";
import { leads, resaleOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  getProjectResaleStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatMoneyCompact,
  vnDateString,
  vnEndOfToday,
  vnMonthStart,
} from "@/lib/format";
import { StatTile } from "@/components/stat-tile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata = { title: "Thưởng resale · HC CRM" };

type Filters = { from?: string; to?: string };

function dayStart(s?: string): Date | null {
  if (!s) return null;
  const d = new Date(`${s}T00:00:00+07:00`);
  return isNaN(d.getTime()) ? null : d;
}
function dayEnd(s?: string): Date | null {
  if (!s) return null;
  const d = new Date(`${s}T23:59:59.999+07:00`);
  return isNaN(d.getTime()) ? null : d;
}

export default async function ResaleReportPage({
  searchParams,
}: {
  searchParams: Promise<Filters>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <p className="text-muted-foreground">Chưa có project nào.</p>;
  }

  const f = await searchParams;
  const from = dayStart(f.from) ?? vnMonthStart();
  const to = dayEnd(f.to) ?? vnEndOfToday();
  const fromStr = vnDateString(from);
  const toStr = f.to ?? vnDateString(vnEndOfToday());

  const [resaleStaff, assignedRows, orderRows, detail] = await Promise.all([
    getProjectResaleStaff(project.id),
    // Lead ĐƯỢC CHIA trong kỳ (resale_assigned_at) theo từng resale
    db
      .select({ rid: leads.resaleUserId, n: sql<number>`count(*)::int` })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, project.id),
          isNotNull(leads.resaleUserId),
          isNotNull(leads.resaleAssignedAt),
          gte(leads.resaleAssignedAt, from),
          lte(leads.resaleAssignedAt, to),
        ),
      )
      .groupBy(leads.resaleUserId),
    // Đơn UP trong kỳ (closed_at) theo từng resale
    db
      .select({
        rid: resaleOrders.resaleUserId,
        n: sql<number>`count(*)::int`,
        val: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .where(
        and(
          eq(resaleOrders.projectId, project.id),
          gte(resaleOrders.closedAt, from),
          lte(resaleOrders.closedAt, to),
        ),
      )
      .groupBy(resaleOrders.resaleUserId),
    // Chi tiết từng đơn tái mua trong kỳ (kèm sale chốt đơn gốc = assignee của lead)
    db.query.resaleOrders.findMany({
      where: and(
        eq(resaleOrders.projectId, project.id),
        gte(resaleOrders.closedAt, from),
        lte(resaleOrders.closedAt, to),
      ),
      orderBy: desc(resaleOrders.closedAt),
      limit: 500,
      with: {
        lead: {
          columns: { name: true, phone: true },
          with: { assignee: { columns: { displayName: true } } },
        },
        resaleUser: { columns: { displayName: true } },
      },
    }),
  ]);

  const assignedByRid = new Map(assignedRows.map((r) => [r.rid, Number(r.n)]));
  const orderByRid = new Map(
    orderRows.map((r) => [r.rid, { n: Number(r.n), val: Number(r.val) }]),
  );

  const summary = resaleStaff
    .map((s) => {
      const assigned = assignedByRid.get(s.id) ?? 0;
      const o = orderByRid.get(s.id) ?? { n: 0, val: 0 };
      return {
        id: s.id,
        name: s.displayName,
        assigned,
        orders: o.n,
        value: o.val,
        upRate: assigned > 0 ? Math.round((o.n / assigned) * 100) : null,
      };
    })
    .sort((a, b) => b.value - a.value || b.orders - a.orders);

  const totals = summary.reduce(
    (t, s) => ({
      assigned: t.assigned + s.assigned,
      orders: t.orders + s.orders,
      value: t.value + s.value,
    }),
    { assigned: 0, orders: 0, value: 0 },
  );
  const qs = new URLSearchParams({ from: fromStr, to: toStr }).toString();

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-heading flex items-center gap-2 text-xl font-semibold">
            <Repeat2 className="text-status-len-don size-5" aria-hidden />
            Thưởng resale
          </h1>
          <p className="text-muted-foreground mt-0.5 text-sm">
            {project.name} · lead được chia theo ngày chia · đơn up theo ngày chốt
          </p>
        </div>
        <div className="flex items-end gap-2">
          <form method="GET" className="flex items-end gap-2">
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">Từ</span>
              <Input type="date" lang="vi-VN" name="from" defaultValue={fromStr} className="h-9" />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">đến</span>
              <Input type="date" lang="vi-VN" name="to" defaultValue={toStr} className="h-9" />
            </label>
            <Button type="submit" size="sm" className="h-9">
              Lọc
            </Button>
          </form>
          <Button asChild variant="outline" size="sm" className="h-9">
            <a href={`/api/export/resale?project=${project.id}&${qs}`}>
              <Download />
              CSV
            </a>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile icon={Repeat2} label="Đơn up · kỳ" value={String(totals.orders)} />
        <StatTile label="Lead được chia" value={String(totals.assigned)} />
        <StatTile
          label="Tỉ lệ up"
          value={totals.assigned > 0 ? `${Math.round((totals.orders / totals.assigned) * 100)}%` : "—"}
        />
        <StatTile
          tone="amber"
          accent
          label="Doanh thu tái mua"
          value={formatMoneyCompact(totals.value)}
        />
      </div>

      {/* Bảng tổng theo resale */}
      <div className="border-border overflow-x-auto rounded-lg border">
        <Table className="min-w-[560px]">
          <TableHeader>
            <TableRow>
              <TableHead>Resale</TableHead>
              <TableHead className="text-right">Lead được chia</TableHead>
              <TableHead className="text-right">Đơn up</TableHead>
              <TableHead className="text-right">Tỉ lệ up</TableHead>
              <TableHead className="text-right">Tổng giá trị up</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summary.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground h-20 text-center">
                  Chưa có tài khoản resale trong job này. Tạo user role resale ở mục
                  Người dùng, rồi chia hàng chờ resale cho họ.
                </TableCell>
              </TableRow>
            )}
            {summary.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell className="text-right tabular-nums">{s.assigned}</TableCell>
                <TableCell className="text-right tabular-nums">{s.orders}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {s.upRate !== null ? `${s.upRate}%` : "—"}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatMoney(s.value)}
                </TableCell>
              </TableRow>
            ))}
            {summary.length > 0 && (
              <TableRow className="bg-muted/50 font-semibold">
                <TableCell>Tổng</TableCell>
                <TableCell className="text-right tabular-nums">{totals.assigned}</TableCell>
                <TableCell className="text-right tabular-nums">{totals.orders}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {totals.assigned > 0 ? `${Math.round((totals.orders / totals.assigned) * 100)}%` : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(totals.value)}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Chi tiết từng đơn — có cột sale chốt đơn gốc để đối chiếu thưởng 2 bên */}
      <div>
        <h2 className="mb-2 text-sm font-semibold">Chi tiết đơn tái mua ({detail.length})</h2>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[720px]">
            <TableHeader>
              <TableRow>
                <TableHead>Ngày chốt</TableHead>
                <TableHead>Khách</TableHead>
                <TableHead>Resale up</TableHead>
                <TableHead>Sale chốt đơn gốc</TableHead>
                <TableHead className="text-right">Giá trị</TableHead>
                <TableHead>Ghi chú</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {detail.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-muted-foreground h-20 text-center">
                    Chưa có đơn tái mua nào trong kỳ.
                  </TableCell>
                </TableRow>
              )}
              {detail.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="text-muted-foreground text-sm">
                    {formatDate(o.closedAt)}
                  </TableCell>
                  <TableCell>
                    <span className="font-medium">{o.lead?.name ?? "—"}</span>{" "}
                    <span className="text-muted-foreground font-mono text-xs">
                      {o.lead?.phone ?? ""}
                    </span>
                  </TableCell>
                  <TableCell>{o.resaleUser?.displayName ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {o.lead?.assignee?.displayName ?? "—"}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(o.value)}
                  </TableCell>
                  <TableCell className="text-muted-foreground max-w-40 truncate text-xs">
                    {o.note ?? ""}
                    {o.capiSent ? "" : " · (đang gửi CAPI)"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-muted-foreground mt-2 text-xs">
          Đơn tái mua ghi nhận theo <b>ngày chốt</b> · {formatDateTime(from)} –{" "}
          {formatDateTime(to)}. Cột “Sale chốt đơn gốc” = người đang gán đơn gốc của
          khách (để đối chiếu chia thưởng 2 bên).
        </p>
      </div>
    </div>
  );
}
