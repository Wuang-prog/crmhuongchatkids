import { and, count, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { Download, ShoppingCart } from "lucide-react";
import { db } from "@/db";
import { leads, resaleOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import {
  formatDateTime,
  formatMoney,
  formatMoneyCompact,
  resolvePeriod,
  vnDateString,
} from "@/lib/format";
import { PeriodFilter } from "@/components/period-filter";
import { StatTile } from "@/components/stat-tile";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata = { title: "Bán hàng · HC CRM" };

const LIMIT = 400;

type SP = { period?: string; from?: string; to?: string };

type SaleRow = {
  kind: "first" | "resale";
  date: Date;
  name: string;
  phone: string;
  product: string | null;
  value: number;
  staff: string | null;
};

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <p className="text-muted-foreground">Chưa có project nào.</p>;
  }

  const sp = await searchParams;
  const { from, to, label } = resolvePeriod(sp.period, sp.from, sp.to);
  const pid = project.id;

  const [firstSum, resaleSum, firstRows, resaleRows] = await Promise.all([
    db
      .select({
        n: count(),
        revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, pid),
          isNotNull(leads.closedAt),
          gte(leads.closedAt, from),
          lte(leads.closedAt, to),
        ),
      ),
    db
      .select({
        n: count(),
        revenue: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .where(
        and(
          eq(resaleOrders.projectId, pid),
          gte(resaleOrders.closedAt, from),
          lte(resaleOrders.closedAt, to),
        ),
      ),
    db.query.leads.findMany({
      where: and(
        eq(leads.projectId, pid),
        isNotNull(leads.closedAt),
        gte(leads.closedAt, from),
        lte(leads.closedAt, to),
      ),
      orderBy: desc(leads.closedAt),
      limit: LIMIT,
      columns: {
        name: true,
        phone: true,
        product: true,
        value: true,
        realValue: true,
        closedAt: true,
      },
      with: { assignee: { columns: { displayName: true } } },
    }),
    db.query.resaleOrders.findMany({
      where: and(
        eq(resaleOrders.projectId, pid),
        gte(resaleOrders.closedAt, from),
        lte(resaleOrders.closedAt, to),
      ),
      orderBy: desc(resaleOrders.closedAt),
      limit: LIMIT,
      with: {
        lead: { columns: { name: true, phone: true } },
        resaleUser: { columns: { displayName: true } },
      },
    }),
  ]);

  const firstN = Number(firstSum[0]?.n ?? 0);
  const resaleN = Number(resaleSum[0]?.n ?? 0);
  const firstRev = Number(firstSum[0]?.revenue ?? 0);
  const resaleRev = Number(resaleSum[0]?.revenue ?? 0);

  const rows: SaleRow[] = [
    ...firstRows.map((l) => ({
      kind: "first" as const,
      date: l.closedAt as Date,
      name: l.name,
      phone: l.phone,
      product: l.product,
      value: l.realValue ?? l.value ?? 0,
      staff: l.assignee?.displayName ?? null,
    })),
    ...resaleRows.map((o) => ({
      kind: "resale" as const,
      date: o.closedAt,
      name: o.lead?.name ?? "—",
      phone: o.lead?.phone ?? "",
      product: o.product,
      value: o.value,
      staff: o.resaleUser?.displayName ?? null,
    })),
  ]
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, 500);

  const qs = new URLSearchParams({
    period: sp.period ?? "month",
    ...(sp.from ? { from: sp.from } : {}),
    ...(sp.to ? { to: sp.to } : {}),
  }).toString();
  const capped = firstN > LIMIT || resaleN > LIMIT;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading flex items-center gap-2 text-xl font-semibold">
            <ShoppingCart className="text-primary size-5" aria-hidden />
            Bán hàng
          </h1>
          <p className="text-muted-foreground mt-0.5 text-sm">
            {project.name} · {label} · đơn đầu + tái mua theo ngày chốt
          </p>
        </div>
        <div className="flex items-end gap-2">
          <PeriodFilter period={sp.period ?? "month"} from={sp.from} to={sp.to} />
          <Button asChild variant="outline" size="sm" className="h-9">
            <a href={`/api/export/sales?project=${pid}&${qs}`}>
              <Download />
              CSV
            </a>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile icon={ShoppingCart} label="Tổng đơn" value={String(firstN + resaleN)} />
        <StatTile label="Đơn đầu" value={String(firstN)} />
        <StatTile label="Tái mua" value={String(resaleN)} />
        <StatTile
          tone="amber"
          accent
          label="Doanh số kỳ"
          value={formatMoneyCompact(firstRev + resaleRev)}
          sub={
            resaleRev > 0
              ? `đơn đầu ${formatMoneyCompact(firstRev)} · tái mua ${formatMoneyCompact(resaleRev)}`
              : undefined
          }
        />
      </div>

      {capped && (
        <p className="text-muted-foreground text-xs">
          Danh sách hiển thị tối đa {LIMIT} đơn mỗi loại (mới nhất) — số tổng phía
          trên vẫn tính đủ. Xuất CSV để xem toàn bộ.
        </p>
      )}

      <div className="border-border overflow-x-auto rounded-lg border">
        <Table className="min-w-[720px]">
          <TableHeader>
            <TableRow>
              <TableHead>Ngày chốt</TableHead>
              <TableHead>Loại</TableHead>
              <TableHead>Khách</TableHead>
              <TableHead>Sản phẩm</TableHead>
              <TableHead>Nhân viên</TableHead>
              <TableHead className="text-right">Giá trị</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-muted-foreground h-20 text-center">
                  Chưa có đơn nào trong kỳ.
                </TableCell>
              </TableRow>
            )}
            {rows.map((r, i) => (
              <TableRow key={i}>
                <TableCell className="text-muted-foreground text-sm">
                  {formatDateTime(r.date)}
                </TableCell>
                <TableCell>
                  <span
                    className={
                      "rounded px-1.5 py-0.5 text-[11px] font-medium " +
                      (r.kind === "resale"
                        ? "bg-status-len-don/10 text-status-len-don"
                        : "bg-status-chot/10 text-status-chot")
                    }
                  >
                    {r.kind === "resale" ? "Tái mua" : "Đơn đầu"}
                  </span>
                </TableCell>
                <TableCell>
                  <span className="font-medium">{r.name}</span>{" "}
                  <span className="text-muted-foreground font-mono text-xs">
                    {r.phone}
                  </span>
                </TableCell>
                <TableCell className="max-w-40 truncate">{r.product ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">{r.staff ?? "—"}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatMoney(r.value)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-muted-foreground text-xs">
        Kỳ: {vnDateString(from)} – {vnDateString(to)}. “Đơn đầu” = lead chốt; “Tái
        mua” = đơn resale up thêm. Doanh số kỳ = tổng cả hai theo ngày chốt.
      </p>
    </div>
  );
}
