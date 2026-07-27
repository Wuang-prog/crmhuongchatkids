import { and, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { Download, Repeat2 } from "lucide-react";
import { db } from "@/db";
import { leads, resaleOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { hideWholesaleByLeadCond } from "@/lib/wholesale";
import {
  getProjectResaleStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  vnDateString,
  vnEndOfToday,
  vnMonthStart,
  vnMonthStartAgo,
} from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { SectionLabel } from "@/components/section-label";
import { StatTile } from "@/components/stat-tile";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/date-field";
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

  const since12 = vnMonthStartAgo(11); // hồi quy 12 tháng (độc lập bộ lọc kỳ)

  const [
    resaleStaff,
    assignedRows,
    orderRows,
    detail,
    chiaMonthly,
    upMonthly,
    bySalePair,
  ] = await Promise.all([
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
        hideWholesaleByLeadCond(user, resaleOrders.leadId),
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
    // HỒI QUY 12 tháng — khách được chia + doanh số đơn GỐC theo tháng CHIA
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${leads.resaleAssignedAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`,
        khach: sql<number>`count(*)::int`,
        goc: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, project.id),
          isNotNull(leads.resaleAssignedAt),
          gte(leads.resaleAssignedAt, since12),
        ),
      )
      .groupBy(sql`1`),
    // HỒI QUY 12 tháng — doanh số UP theo tháng CHỐT đơn tái mua
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${resaleOrders.closedAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`,
        up: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .where(
        and(
          eq(resaleOrders.projectId, project.id),
          gte(resaleOrders.closedAt, since12),
        ),
      )
      .groupBy(sql`1`),
    // MỤC 27 — doanh số up theo cặp RESALE × SALE GỐC (lead.assigned_to): "Chúc chăm số
    // của Tín được bao nhiêu" → thưởng cho sale có số được chăm tốt. Kỳ theo bộ lọc.
    db
      .select({
        rid: resaleOrders.resaleUserId,
        sid: leads.assignedTo,
        n: sql<number>`count(*)::int`,
        val: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .innerJoin(leads, eq(leads.id, resaleOrders.leadId))
      .where(
        and(
          eq(resaleOrders.projectId, project.id),
          gte(resaleOrders.closedAt, from),
          lte(resaleOrders.closedAt, to),
        ),
      )
      .groupBy(resaleOrders.resaleUserId, leads.assignedTo),
  ]);

  // Tên resale + sale cho bảng cặp — 1 query gộp mọi uid xuất hiện.
  const pairUids = [
    ...new Set(
      bySalePair.flatMap((r) => [r.rid, r.sid]).filter((v): v is number => v != null),
    ),
  ];
  const pairUsers =
    pairUids.length > 0
      ? await db.query.users.findMany({
          where: (u, { inArray: inArr }) => inArr(u.id, pairUids),
          columns: { id: true, displayName: true },
        })
      : [];
  const pairName = new Map(pairUsers.map((u) => [u.id, u.displayName]));
  const salePairs = bySalePair
    .map((r) => ({
      resale: pairName.get(r.rid) ?? `#${r.rid}`,
      sale: r.sid != null ? (pairName.get(r.sid) ?? `#${r.sid}`) : "— (không có sale gốc)",
      n: Number(r.n),
      val: Number(r.val),
    }))
    .sort((a, b) => a.resale.localeCompare(b.resale, "vi") || b.val - a.val);

  // Dựng 12 tháng liên tục + luỹ kế doanh số up
  const regMonths: {
    key: string;
    label: string;
    khach: number;
    goc: number;
    up: number;
    cumUp: number;
  }[] = [];
  let cumUp = 0;
  for (let i = 11; i >= 0; i--) {
    const shifted = new Date(vnMonthStartAgo(i).getTime() + 7 * 3600_000);
    const key = `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
    const c = chiaMonthly.find((r) => r.month === key);
    const u = upMonthly.find((r) => r.month === key);
    const up = Number(u?.up ?? 0);
    cumUp += up;
    regMonths.push({
      key,
      label: `${key.slice(5, 7)}/${key.slice(2, 4)}`,
      khach: Number(c?.khach ?? 0),
      goc: Number(c?.goc ?? 0),
      up,
      cumUp,
    });
  }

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
    <div className="space-y-4 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={Repeat2}
        title="Thưởng resale"
        description={`${project.name} · lead được chia theo ngày chia · đơn up theo ngày chốt`}
        actions={
          <div className="flex flex-wrap items-end gap-2">
            <form method="GET" className="flex items-end gap-2">
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">Từ</span>
                <DateField name="from" defaultValue={fromStr} className="w-[150px]" />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">đến</span>
                <DateField name="to" defaultValue={toStr} className="w-[150px]" />
              </label>
              <Button type="submit" size="sm" className="h-9 pointer-coarse:h-11">
                Lọc
              </Button>
            </form>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 pointer-coarse:h-11"
            >
              <a href={`/api/export/resale?project=${project.id}&${qs}`}>
                <Download />
                CSV
              </a>
            </Button>
          </div>
        }
      />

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
          value={formatMoney(totals.value)}
        />
      </div>

      {/* Bảng tổng theo resale */}
      <section className="space-y-2">
      <SectionLabel>Tổng theo resale · kỳ đã chọn</SectionLabel>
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
      </section>

      {/* MỤC 27 — doanh số up theo cặp Resale × Sale gốc: "Chúc chăm số của Tín được
          bao nhiêu/tháng" → căn cứ tính thưởng cho SALE có số được chăm tốt. */}
      <section className="space-y-2">
        <SectionLabel>Doanh số up theo sale gốc · kỳ đã chọn</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[560px]">
            <TableHeader>
              <TableRow>
                <TableHead>Resale chăm</TableHead>
                <TableHead>Sale chốt đơn gốc</TableHead>
                <TableHead className="text-right">Đơn up</TableHead>
                <TableHead className="text-right">Doanh số up</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {salePairs.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-muted-foreground h-20 text-center">
                    Chưa có đơn tái mua nào trong kỳ.
                  </TableCell>
                </TableRow>
              )}
              {salePairs.map((p) => (
                <TableRow key={`${p.resale}·${p.sale}`}>
                  <TableCell className="font-medium">{p.resale}</TableCell>
                  <TableCell>{p.sale}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.n}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(p.val)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-muted-foreground text-xs">
          Nhóm theo người chốt đơn GỐC của khách (sale được gán lead) — khách import từ
          Nhanh không có sale gốc hiện ở dòng “—”.
        </p>
      </section>

      {/* Chi tiết từng đơn — có cột sale chốt đơn gốc để đối chiếu thưởng 2 bên */}
      <section className="space-y-2">
        <SectionLabel>Chi tiết đơn tái mua ({detail.length})</SectionLabel>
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
      </section>

      {/* Hồi quy resale 12 tháng — độc lập bộ lọc kỳ ở trên */}
      <section className="space-y-2">
        <SectionLabel>Hồi quy resale · 12 tháng</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[560px]">
            <TableHeader>
              <TableRow>
                <TableHead>Tháng</TableHead>
                <TableHead className="text-right">Khách nhận</TableHead>
                <TableHead className="text-right">DS đơn gốc</TableHead>
                <TableHead className="text-right">DS up</TableHead>
                <TableHead className="text-right">Luỹ kế up</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {regMonths.map((m) => (
                <TableRow key={m.key}>
                  <TableCell className="font-mono">{m.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{m.khach}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {m.goc > 0 ? formatMoney(m.goc) : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {m.up > 0 ? formatMoney(m.up) : "—"}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(m.cumUp)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-muted-foreground mt-2 text-xs">
          Khách nhận &amp; DS đơn gốc theo <b>tháng được chia</b> cho resale · DS up
          theo <b>tháng chốt</b> đơn tái mua · Luỹ kế up = cộng dồn DS up từ đầu bảng.
        </p>
      </section>
    </div>
  );
}
