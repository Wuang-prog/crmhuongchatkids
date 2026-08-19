import { and, count, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { Download, ShoppingCart } from "lucide-react";
import { db } from "@/db";
import { leads, resaleOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { hideWholesaleCond } from "@/lib/wholesale";
import { hideWholesaleByLeadCond } from "@/lib/wholesale";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import {
  formatDateTime,
  formatMoney,
  resolvePeriod,
  vnDateString,
} from "@/lib/format";
import { PeriodFilter } from "@/components/period-filter";
import { StatTile } from "@/components/stat-tile";
import { PageHeader } from "@/components/page-header";
import { PhoneChip } from "@/components/phone-chip";
import { EmptyState } from "@/components/empty-state";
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
          hideWholesaleCond(user),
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
          hideWholesaleByLeadCond(user, resaleOrders.leadId),
        ),
      ),
    db.query.leads.findMany({
      where: and(
        eq(leads.projectId, pid),
        isNotNull(leads.closedAt),
        gte(leads.closedAt, from),
        lte(leads.closedAt, to),
        hideWholesaleCond(user),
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
        hideWholesaleByLeadCond(user, resaleOrders.leadId),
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
    <div className="space-y-3 lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        icon={ShoppingCart}
        title="Bán hàng"
        description={`${project.name} · ${label} · đơn đầu + tái mua theo ngày chốt`}
        actions={
          <>
            <PeriodFilter
              period={sp.period ?? "month"}
              from={sp.from}
              to={sp.to}
            />
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 pointer-coarse:min-h-11"
            >
              <a href={`/api/export/sales?project=${pid}&${qs}`}>
                <Download />
                CSV
              </a>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile icon={ShoppingCart} label="Tổng đơn" value={String(firstN + resaleN)} />
        <StatTile label="Đơn đầu" value={String(firstN)} />
        <StatTile label="Tái mua" value={String(resaleN)} />
        <StatTile
          tone="amber"
          accent
          label="Doanh số kỳ"
          value={formatMoney(firstRev + resaleRev)}
          sub={
            resaleRev > 0
              ? `đơn đầu ${formatMoney(firstRev)} · tái mua ${formatMoney(resaleRev)}`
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

      {rows.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="Chưa có đơn nào trong kỳ"
          description="Thử đổi kỳ lọc phía trên — đơn được gom theo ngày chốt."
        />
      ) : (
        <>
        {/* MOBILE: bảng 6 cột rộng 832px trong khung 364px → cột "Giá trị" và "Nhân
            viên" (2 cột QL cần nhất) nằm ngoài màn, phải cuộn ngang mới thấy. Đổi sang
            thẻ dọc: mọi thông tin trong 1 màn, không cuộn ngang. */}
        <ul className="space-y-2 md:hidden">
          {rows.map((r, i) => (
            <li
              key={i}
              className="bg-card border-border rounded-lg border p-3 shadow-xs"
              style={{
                borderLeftColor:
                  r.kind === "resale"
                    ? "var(--status-len-don)"
                    : "var(--status-chot)",
                borderLeftWidth: 3,
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium">{r.name}</p>
                  {r.phone && (
                    <PhoneChip phone={r.phone} variant="plain" className="mt-0.5" />
                  )}
                </div>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-semibold tabular-nums">
                    {formatMoney(r.value)}
                  </span>
                  <span
                    className={
                      "mt-0.5 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium " +
                      (r.kind === "resale"
                        ? "bg-status-len-don/10 text-status-len-don"
                        : "bg-status-chot/10 text-status-chot")
                    }
                  >
                    {r.kind === "resale" ? "Tái mua" : "Đơn đầu"}
                  </span>
                </span>
              </div>
              <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                <span className="tabular-nums">{formatDateTime(r.date)}</span>
                <span>NV: {r.staff ?? "—"}</span>
              </div>
              <p className="text-muted-foreground mt-0.5 truncate text-xs">
                {r.product ?? "—"}
              </p>
            </li>
          ))}
        </ul>

        <div className="border-border hidden overflow-auto rounded-lg border md:block lg:min-h-0 lg:flex-1">
          <Table className="min-w-[720px]">
            <TableHeader className="bg-card sticky top-0 z-10">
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
              {rows.map((r, i) => (
                <TableRow key={i}>
                  <TableCell className="text-muted-foreground text-sm tabular-nums">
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
                    <div className="font-medium">{r.name}</div>
                    {r.phone && <PhoneChip phone={r.phone} variant="plain" />}
                  </TableCell>
                  <TableCell className="max-w-40 truncate">
                    {r.product ?? "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {r.staff ?? "—"}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(r.value)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        </>
      )}
      <p className="text-muted-foreground text-xs">
        Kỳ: {vnDateString(from)} – {vnDateString(to)}. “Đơn đầu” = lead chốt; “Tái
        mua” = đơn resale up thêm. Doanh số kỳ = tổng cả hai theo ngày chốt.
      </p>
    </div>
  );
}
