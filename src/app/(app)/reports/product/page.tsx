import { and, count, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { Boxes, Package, ShoppingCart, Wallet } from "lucide-react";
import { db } from "@/db";
import { leads, resaleOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { formatMoney, resolvePeriod } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { SectionLabel } from "@/components/section-label";
import { PeriodFilter } from "@/components/period-filter";
import { StatTile } from "@/components/stat-tile";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata = { title: "Báo cáo sản phẩm · HC CRM" };

type SP = { period?: string; from?: string; to?: string };

type Agg = { name: string; orders: number; qty: number; revenue: number };

export default async function ProductReportPage({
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

  // Chuẩn hóa nhẹ để gộp: lower(btrim(product)). Hiển thị = min(btrim) (1 cách viết).
  const [firstRows, resaleRows] = await Promise.all([
    db
      .select({
        key: sql<string>`lower(btrim(${leads.product}))`,
        name: sql<string>`min(btrim(${leads.product}))`,
        orders: count(),
        qty: sql<number>`coalesce(sum(coalesce(${leads.qty}, 1)), 0)::int`,
        revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, pid),
          isNotNull(leads.closedAt),
          gte(leads.closedAt, from),
          lte(leads.closedAt, to),
          isNotNull(leads.product),
          sql`btrim(${leads.product}) <> ''`,
        ),
      )
      .groupBy(sql`lower(btrim(${leads.product}))`),
    db
      .select({
        key: sql<string>`lower(btrim(${resaleOrders.product}))`,
        name: sql<string>`min(btrim(${resaleOrders.product}))`,
        orders: count(),
        revenue: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .where(
        and(
          eq(resaleOrders.projectId, pid),
          gte(resaleOrders.closedAt, from),
          lte(resaleOrders.closedAt, to),
          isNotNull(resaleOrders.product),
          sql`btrim(${resaleOrders.product}) <> ''`,
        ),
      )
      .groupBy(sql`lower(btrim(${resaleOrders.product}))`),
  ]);

  const map = new Map<string, Agg>();
  for (const r of firstRows) {
    map.set(r.key, {
      name: r.name,
      orders: Number(r.orders),
      qty: Number(r.qty),
      revenue: Number(r.revenue),
    });
  }
  for (const r of resaleRows) {
    const e = map.get(r.key) ?? { name: r.name, orders: 0, qty: 0, revenue: 0 };
    // đơn tái mua tính 1 sản phẩm/đơn → qty += số đơn
    e.orders += Number(r.orders);
    e.qty += Number(r.orders);
    e.revenue += Number(r.revenue);
    if (!e.name) e.name = r.name;
    map.set(r.key, e);
  }
  const rows = [...map.values()].sort(
    (a, b) => b.revenue - a.revenue || b.qty - a.qty,
  );
  const totals = rows.reduce(
    (t, r) => ({
      orders: t.orders + r.orders,
      qty: t.qty + r.qty,
      revenue: t.revenue + r.revenue,
    }),
    { orders: 0, qty: 0, revenue: 0 },
  );

  return (
    <div className="space-y-4 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={Package}
        title="Báo cáo sản phẩm"
        description={`${project.name} · ${label} · gồm đơn đầu + tái mua, theo ngày chốt`}
        actions={
          <PeriodFilter period={sp.period ?? "month"} from={sp.from} to={sp.to} />
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatTile
          icon={ShoppingCart}
          label="Số đơn · kỳ"
          value={String(totals.orders)}
        />
        <StatTile icon={Boxes} label="Số lượng" value={String(totals.qty)} />
        <StatTile
          icon={Wallet}
          tone="amber"
          accent
          label="Doanh thu"
          value={formatMoney(totals.revenue)}
        />
      </div>

      <section className="space-y-2">
      <SectionLabel>Chi tiết theo sản phẩm</SectionLabel>
      <div className="border-border overflow-x-auto rounded-lg border">
        <Table className="min-w-[520px]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">#</TableHead>
              <TableHead>Sản phẩm</TableHead>
              <TableHead className="text-right">Số đơn</TableHead>
              <TableHead className="text-right">Số lượng</TableHead>
              <TableHead className="text-right">Doanh thu</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground h-20 text-center">
                  Chưa có đơn nào (có ghi sản phẩm) trong kỳ.
                </TableCell>
              </TableRow>
            )}
            {rows.map((r, i) => (
              <TableRow key={r.name + i}>
                <TableCell className="text-muted-foreground font-mono">
                  {i + 1}
                </TableCell>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell className="text-right tabular-nums">{r.orders}</TableCell>
                <TableCell className="text-right tabular-nums">{r.qty}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatMoney(r.revenue)}
                </TableCell>
              </TableRow>
            ))}
            {rows.length > 0 && (
              <TableRow className="bg-muted/50 font-semibold">
                <TableCell />
                <TableCell>Tổng</TableCell>
                <TableCell className="text-right tabular-nums">{totals.orders}</TableCell>
                <TableCell className="text-right tabular-nums">{totals.qty}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(totals.revenue)}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      </section>

      <p className="text-muted-foreground text-xs leading-relaxed">
        Gộp theo tên sản phẩm đã chuẩn hóa nhẹ (bỏ khoảng trắng thừa + không phân
        biệt hoa/thường). <b>Giới hạn:</b> các cách viết khác nhau của cùng 1 sản
        phẩm (vd “Canxi” vs “Canxi hộp 2”) sẽ tách thành dòng riêng — gõ tên thống
        nhất để gộp đúng. Đơn tái mua tính 1 sản phẩm/đơn; đơn (đầu hoặc tái mua)
        <b> chưa ghi sản phẩm</b> không lên bảng này.
      </p>
    </div>
  );
}
