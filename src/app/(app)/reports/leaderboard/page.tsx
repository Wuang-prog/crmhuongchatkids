import { and, count, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { Medal, Repeat2, Trophy } from "lucide-react";
import { db } from "@/db";
import { leads, resaleOrders, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
// KHÁCH SỈ nằm ngoài MỌI con số của QL (quy tắc đã ghi ở dashboard). Thiếu lọc thì bảng
// xếp hạng ra số khác /reports/monthly cùng kỳ, và QL nhìn thấy doanh số khách sỉ của sếp.
import { hideWholesaleByLeadCond, hideWholesaleCond } from "@/lib/wholesale";
import { landingOnlyFilter } from "@/lib/lead-source";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { ROLE_LABEL } from "@/lib/format";
import { formatMoney, resolvePeriod } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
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
import { NoProject } from "@/components/no-project";

export const metadata = { title: "Bảng xếp hạng · Hương Chất Kids - CRM" };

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
  // Doanh thu / đơn TOÀN JOB — chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const sp = await searchParams;
  const { from, to, label } = resolvePeriod(sp.period, sp.from, sp.to);
  const pid = project.id;

  // XẾP HẠNG THEO NGƯỜI THỰC SỰ ĐƯỢC CHIA LEAD — không lọc trước theo role. QL/admin
  // "nhận về tôi" gọi lead như sale, hoặc được chia số chăm sóc, đều phải lên bảng
  // (chốt 25/07/2026). Vì thế gom thẳng theo assigned_to / resale_user_id, rồi mới tra
  // tên + vai trò từ bảng users.
  const [received, closed, assigned, orders] = await Promise.all([
    // Sale: lead NHẬN trong kỳ (assigned_at).
    // `landing` tách riêng vì tỉ lệ chốt phải tính trên lead landing ở CẢ tử lẫn mẫu:
    // 101 lead nhập từ Nhanh trên prod CÓ `assigned_at`, mà chúng vào CRM đã ở trạng thái
    // chốt sẵn — để lẫn vào là sale nào ôm nhiều đơn nhập nhất trông như chốt giỏi nhất.
    // (Lead nạp từ CSV Sheet cũ thì NGƯỢC LẠI: vẫn là lead landing, vẫn tính.)
    // Xem `lead-source.ts`.
    db
      .select({ uid: leads.assignedTo, n: count(), landing: landingOnlyFilter() })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, pid),
          isNotNull(leads.assignedTo),
          isNotNull(leads.assignedAt),
          gte(leads.assignedAt, from),
          lte(leads.assignedAt, to),
          hideWholesaleCond(user),
        ),
      )
      .groupBy(leads.assignedTo),
    // Sale: ĐƠN CHỐT + doanh số đơn đầu trong kỳ (closed_at)
    db
      .select({
        uid: leads.assignedTo,
        n: count(),
        landing: landingOnlyFilter(),
        // TIỀN không lọc: đơn import là doanh thu thật.
        revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, pid),
          isNotNull(leads.assignedTo),
          isNotNull(leads.closedAt),
          gte(leads.closedAt, from),
          lte(leads.closedAt, to),
          hideWholesaleCond(user),
        ),
      )
      .groupBy(leads.assignedTo),
    // Resale: lead ĐƯỢC CHIA trong kỳ (resale_assigned_at)
    db
      .select({ uid: leads.resaleUserId, n: count() })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, pid),
          isNotNull(leads.resaleUserId),
          isNotNull(leads.resaleAssignedAt),
          gte(leads.resaleAssignedAt, from),
          lte(leads.resaleAssignedAt, to),
          hideWholesaleCond(user),
        ),
      )
      .groupBy(leads.resaleUserId),
    // Resale: ĐƠN UP + doanh số up trong kỳ (resale_orders.closed_at)
    db
      .select({
        uid: resaleOrders.resaleUserId,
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
      )
      .groupBy(resaleOrders.resaleUserId),
  ]);

  // Tra tên + vai trò cho MỌI uid xuất hiện ở 4 nhóm trên (một người có thể vừa là sale
  // vừa được chia resale). 1 query gộp thay vì lọc theo danh sách role cứng.
  const uidSet = new Set<number>();
  for (const r of received) if (r.uid != null) uidSet.add(r.uid);
  for (const r of closed) if (r.uid != null) uidSet.add(r.uid);
  for (const r of assigned) if (r.uid != null) uidSet.add(r.uid);
  for (const r of orders) if (r.uid != null) uidSet.add(r.uid);
  const uids = [...uidSet];
  const userRows =
    uids.length > 0
      ? await db
          .select({
            id: users.id,
            displayName: users.displayName,
            role: users.role,
          })
          .from(users)
          .where(inArray(users.id, uids))
      : [];
  const userMap = new Map(userRows.map((u) => [u.id, u]));

  const recBy = new Map(
    received.map((r) => [r.uid, { n: Number(r.n), landing: Number(r.landing ?? 0) }]),
  );
  const closedBy = new Map(
    closed.map((r) => [
      r.uid,
      { n: Number(r.n), landing: Number(r.landing ?? 0), rev: Number(r.revenue) },
    ]),
  );
  const assignBy = new Map(assigned.map((r) => [r.uid, Number(r.n)]));
  const orderBy = new Map(
    orders.map((r) => [r.uid, { n: Number(r.n), rev: Number(r.revenue) }]),
  );

  const tenVaiTro = (uid: number) => {
    const u = userMap.get(uid);
    return {
      name: u?.displayName ?? `#${uid}`,
      role: u ? ROLE_LABEL[u.role] : null,
    };
  };

  // Ai có mặt ở nhóm "nhận lead" HOẶC "chốt đơn" đều lên bảng Sale — kể cả QL/admin.
  const saleUids = [
    ...new Set([...recBy.keys(), ...closedBy.keys()].filter((v): v is number => v != null)),
  ];
  const saleBoard = saleUids
    .map((uid) => {
      const r = recBy.get(uid) ?? { n: 0, landing: 0 };
      const c = closedBy.get(uid) ?? { n: 0, landing: 0, rev: 0 };
      return {
        id: uid,
        ...tenVaiTro(uid),
        nhan: r.n,
        chot: c.n,
        revenue: c.rev,
        // Tỉ lệ chốt: lead landing ở cả tử lẫn mẫu (xem chú thích ở query trên).
        rate: r.landing > 0 ? Math.round((c.landing / r.landing) * 100) : null,
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.chot - a.chot)
    .slice(0, TOP);

  const resaleUids = [
    ...new Set([...assignBy.keys(), ...orderBy.keys()].filter((v): v is number => v != null)),
  ];
  const resaleBoard = resaleUids
    .map((uid) => {
      const chia = assignBy.get(uid) ?? 0;
      const o = orderBy.get(uid) ?? { n: 0, rev: 0 };
      return {
        id: uid,
        ...tenVaiTro(uid),
        chia,
        up: o.n,
        revenue: o.rev,
        rate: chia > 0 ? Math.round((o.n / chia) * 100) : null,
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.up - a.up)
    .slice(0, TOP);

  return (
    <div className="space-y-4 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={Trophy}
        title="Bảng xếp hạng"
        description={`${project.name} · ${label} · top ${TOP} theo doanh số`}
        actions={
          <PeriodFilter period={sp.period ?? "month"} from={sp.from} to={sp.to} />
        }
      />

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
                    <TableCell className="font-medium">
                      {r.name}
                      {r.role && (
                        <span className="text-muted-foreground ml-1.5 text-xs font-normal">
                          {r.role}
                        </span>
                      )}
                    </TableCell>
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
          <p className="text-muted-foreground mt-2 text-xs leading-relaxed">
            <b>Tỉ lệ chốt</b> chỉ tính trên <b>lead landing</b> (gồm cả lead nạp từ CSV
            Sheet cũ — đó là lead quảng cáo thật) — <b>đơn nhập từ Nhanh</b> vào CRM đã ở
            trạng thái chốt sẵn, để lẫn vào thì ai ôm nhiều đơn nhập nhất sẽ trông như
            chốt giỏi nhất. Cột <b>Lead nhận</b>,{" "}
            <b>Đơn chốt</b> và <b>Doanh số</b> vẫn là tổng đầy đủ.
          </p>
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
                    <TableCell className="font-medium">
                      {r.name}
                      {r.role && (
                        <span className="text-muted-foreground ml-1.5 text-xs font-normal">
                          {r.role}
                        </span>
                      )}
                    </TableCell>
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
