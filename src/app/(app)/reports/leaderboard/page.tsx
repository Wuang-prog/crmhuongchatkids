import { and, count, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { Medal, Repeat2, Trophy } from "lucide-react";
import { db } from "@/db";
import { leads, resaleOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  getProjectResaleStaff,
  getProjectStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { formatMoney, resolvePeriod } from "@/lib/format";
import { PeriodFilter } from "@/components/period-filter";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const metadata = { title: "Bảng xếp hạng · HC CRM" };

const TOP = 10;

type SP = { period?: string; from?: string; to?: string };

function rankCls(i: number): string {
  if (i === 0) return "text-amber-500";
  if (i === 1) return "text-slate-400";
  if (i === 2) return "text-orange-600";
  return "text-muted-foreground";
}

export default async function LeaderboardPage({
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

  const [saleStaff, resaleStaff] = await Promise.all([
    getProjectStaff(pid),
    getProjectResaleStaff(pid),
  ]);
  const saleIds = saleStaff.map((s) => s.id);
  const resaleIds = resaleStaff.map((s) => s.id);

  const [received, closed, assigned, orders] = await Promise.all([
    // Sale: lead NHẬN trong kỳ (assigned_at)
    saleIds.length > 0
      ? db
          .select({ uid: leads.assignedTo, n: count() })
          .from(leads)
          .where(
            and(
              eq(leads.projectId, pid),
              inArray(leads.assignedTo, saleIds),
              isNotNull(leads.assignedAt),
              gte(leads.assignedAt, from),
              lte(leads.assignedAt, to),
            ),
          )
          .groupBy(leads.assignedTo)
      : Promise.resolve([] as { uid: number | null; n: number }[]),
    // Sale: ĐƠN CHỐT + doanh số đơn đầu trong kỳ (closed_at)
    saleIds.length > 0
      ? db
          .select({
            uid: leads.assignedTo,
            n: count(),
            revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
          })
          .from(leads)
          .where(
            and(
              eq(leads.projectId, pid),
              inArray(leads.assignedTo, saleIds),
              isNotNull(leads.closedAt),
              gte(leads.closedAt, from),
              lte(leads.closedAt, to),
            ),
          )
          .groupBy(leads.assignedTo)
      : Promise.resolve(
          [] as { uid: number | null; n: number; revenue: number }[],
        ),
    // Resale: lead ĐƯỢC CHIA trong kỳ (resale_assigned_at)
    resaleIds.length > 0
      ? db
          .select({ uid: leads.resaleUserId, n: count() })
          .from(leads)
          .where(
            and(
              eq(leads.projectId, pid),
              inArray(leads.resaleUserId, resaleIds),
              isNotNull(leads.resaleAssignedAt),
              gte(leads.resaleAssignedAt, from),
              lte(leads.resaleAssignedAt, to),
            ),
          )
          .groupBy(leads.resaleUserId)
      : Promise.resolve([] as { uid: number | null; n: number }[]),
    // Resale: ĐƠN UP + doanh số up trong kỳ (resale_orders.closed_at)
    resaleIds.length > 0
      ? db
          .select({
            uid: resaleOrders.resaleUserId,
            n: count(),
            revenue: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
          })
          .from(resaleOrders)
          .where(
            and(
              eq(resaleOrders.projectId, pid),
              inArray(resaleOrders.resaleUserId, resaleIds),
              gte(resaleOrders.closedAt, from),
              lte(resaleOrders.closedAt, to),
            ),
          )
          .groupBy(resaleOrders.resaleUserId)
      : Promise.resolve(
          [] as { uid: number; n: number; revenue: number }[],
        ),
  ]);

  const recBy = new Map(received.map((r) => [r.uid, Number(r.n)]));
  const closedBy = new Map(
    closed.map((r) => [r.uid, { n: Number(r.n), rev: Number(r.revenue) }]),
  );
  const assignBy = new Map(assigned.map((r) => [r.uid, Number(r.n)]));
  const orderBy = new Map(
    orders.map((r) => [r.uid, { n: Number(r.n), rev: Number(r.revenue) }]),
  );

  const saleBoard = saleStaff
    .map((s) => {
      const nhan = recBy.get(s.id) ?? 0;
      const c = closedBy.get(s.id) ?? { n: 0, rev: 0 };
      return {
        id: s.id,
        name: s.displayName,
        nhan,
        chot: c.n,
        revenue: c.rev,
        rate: nhan > 0 ? Math.round((c.n / nhan) * 100) : null,
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.chot - a.chot)
    .slice(0, TOP);

  const resaleBoard = resaleStaff
    .map((s) => {
      const chia = assignBy.get(s.id) ?? 0;
      const o = orderBy.get(s.id) ?? { n: 0, rev: 0 };
      return {
        id: s.id,
        name: s.displayName,
        chia,
        up: o.n,
        revenue: o.rev,
        rate: chia > 0 ? Math.round((o.n / chia) * 100) : null,
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.up - a.up)
    .slice(0, TOP);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading flex items-center gap-2 text-xl font-semibold">
            <Trophy className="size-5 text-amber-500" aria-hidden />
            Bảng xếp hạng
          </h1>
          <p className="text-muted-foreground mt-0.5 text-sm">
            {project.name} · {label} · top {TOP} theo doanh số
          </p>
        </div>
        <PeriodFilter period={sp.period ?? "month"} from={sp.from} to={sp.to} />
      </div>

      <Tabs defaultValue="sale">
        <TabsList>
          <TabsTrigger value="sale">Sale</TabsTrigger>
          <TabsTrigger value="resale">Resale</TabsTrigger>
        </TabsList>

        <TabsContent value="sale" className="mt-3">
          <div className="border-border overflow-x-auto rounded-lg border">
            <Table className="min-w-[520px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>Sale</TableHead>
                  <TableHead className="text-right">Lead nhận</TableHead>
                  <TableHead className="text-right">Đơn chốt</TableHead>
                  <TableHead className="text-right">Tỉ lệ chốt</TableHead>
                  <TableHead className="text-right">Doanh số</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {saleBoard.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-muted-foreground h-20 text-center">
                      Chưa có dữ liệu sale trong kỳ.
                    </TableCell>
                  </TableRow>
                )}
                {saleBoard.map((r, i) => (
                  <TableRow key={r.id}>
                    <TableCell className={`font-mono font-semibold ${rankCls(i)}`}>
                      {i < 3 ? <Medal className="inline size-4" aria-hidden /> : i + 1}
                    </TableCell>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.nhan}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.chot}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.rate !== null ? `${r.rate}%` : "—"}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatMoney(r.revenue)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="resale" className="mt-3">
          <div className="border-border overflow-x-auto rounded-lg border">
            <Table className="min-w-[520px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>Resale</TableHead>
                  <TableHead className="text-right">Lead được chia</TableHead>
                  <TableHead className="text-right">Đơn up</TableHead>
                  <TableHead className="text-right">Tỉ lệ up</TableHead>
                  <TableHead className="text-right">Doanh số up</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {resaleBoard.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-muted-foreground h-20 text-center">
                      Chưa có dữ liệu resale trong kỳ (chưa tạo tài khoản resale hoặc
                      chưa có đơn tái mua).
                    </TableCell>
                  </TableRow>
                )}
                {resaleBoard.map((r, i) => (
                  <TableRow key={r.id}>
                    <TableCell className={`font-mono font-semibold ${rankCls(i)}`}>
                      {i < 3 ? (
                        <Repeat2 className="inline size-4" aria-hidden />
                      ) : (
                        i + 1
                      )}
                    </TableCell>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.chia}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.up}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.rate !== null ? `${r.rate}%` : "—"}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatMoney(r.revenue)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      <p className="text-muted-foreground text-xs">
        Sale: lead nhận theo ngày được chia · đơn chốt &amp; doanh số theo ngày
        chốt. Resale: lead được chia theo ngày chia · đơn up &amp; doanh số theo
        ngày chốt đơn tái mua. Tỉ lệ = đơn / lead trong kỳ.
      </p>
    </div>
  );
}
