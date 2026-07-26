import Link from "next/link";
import { and, asc, count, desc, eq, inArray, isNull, isNotNull, lte, sql } from "drizzle-orm";
import {
  CalendarClock,
  Database,
  HeartHandshake,
  Inbox,
  Truck,
  Upload,
  Webhook,
} from "lucide-react";
import { db } from "@/db";
import { leads, type Lead } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  getProjectResaleStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { hideWholesaleCond } from "@/lib/wholesale";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  vnEndOfToday,
} from "@/lib/format";
import { STATUS_META, StatusBadge } from "@/lib/status-meta";
import { resaleEligibleCond, resaleVisibleCond } from "@/lib/resale-gate";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/date-field";
import { PageHeader } from "@/components/page-header";
import { PhoneChip } from "@/components/phone-chip";
import { EmptyState } from "@/components/empty-state";
import { shippingOrders } from "@/db/schema";
import { NHANH_IMPORT_PROJECT_SLUG } from "@/lib/nhanh-import-success";
import { ResaleAssignClient } from "./resale-assign-client";
import { ResaleReassignClient } from "./resale-reassign-client";
import { ImportNhanhSuccessButton } from "./import-success-button";

export const metadata = { title: "Chăm sóc sau bán · HC CRM" };

type Filters = {
  from?: string;
  to?: string;
  dfrom?: string;
  dto?: string;
  qmon?: string; // "YYYY-MM" — lọc hàng chờ chia theo tháng chốt
};

/** "2026-06" → "Tháng 6/2026". */
function monthLabel(mon: string): string {
  const [y, m] = mon.split("-");
  return `Tháng ${Number(m)}/${y}`;
}

function dayStart(s?: string) {
  if (!s) return null;
  const d = new Date(`${s}T00:00:00+07:00`);
  return isNaN(d.getTime()) ? null : d;
}
function dayEnd(s?: string) {
  if (!s) return null;
  const d = new Date(`${s}T23:59:59.999+07:00`);
  return isNaN(d.getTime()) ? null : d;
}

function ResaleRow({ lead, highlight }: { lead: Lead; highlight?: boolean }) {
  return (
    <Link
      href={`/lead/${lead.id}`}
      className="bg-card border-border hover:border-primary/40 hc-lift block h-full rounded-lg border p-3 transition-colors focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
      style={{
        borderLeftColor: `var(${STATUS_META[lead.status].cssVar})`,
        borderLeftWidth: 3,
        ...(highlight
          ? {
              backgroundColor:
                "color-mix(in oklab, var(--accent-warm) 7%, var(--card))",
            }
          : {}),
      }}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{lead.name}</span>
        <StatusBadge status={lead.status} />
      </div>
      <div className="mt-0.5">
        <PhoneChip phone={lead.phone} variant="plain" />
      </div>
      <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
        <span>Chốt: {formatMoney(lead.realValue ?? lead.value)}</span>
        <span>Giao: {formatDate(lead.deliveredAt)}</span>
        {lead.resaleNextAt && (
          <span
            className={highlight ? "text-accent-warm font-medium" : undefined}
          >
            <CalendarClock className="mr-0.5 inline size-3" aria-hidden />
            Chăm: {formatDateTime(lead.resaleNextAt)}
          </span>
        )}
      </div>
      {lead.resaleNote && (
        <p className="text-muted-foreground mt-1 truncate text-xs">
          {lead.resaleNote}
        </p>
      )}
    </Link>
  );
}

export default async function ResalePage({
  searchParams,
}: {
  searchParams: Promise<Filters>;
}) {
  const user = await requireUser();
  // Màn quản lý chăm sóc (giao số + xem toàn bộ) — chỉ admin/QL.
  // Sale xem "Chăm sóc" của mình trong tab ở /my.
  requireRolePage(user, ["admin", "ql"]);
  const f = await searchParams;

  // "Hôm nay" theo giờ VN, không theo giờ server (UTC)
  const endToday = vnEndOfToday();
  // Server component chạy mỗi request — lấy mốc hiện tại 1 lần cho badge "Mới giao".
  // eslint-disable-next-line react-hooks/purity
  const freshCutoff = Date.now() - 3 * 86400_000;

  const { project } = await getSelectedProject(user);
  if (!project) {
    return <p className="text-muted-foreground">Chưa có project nào.</p>;
  }
  const heading = project.name;
  const scopeConds = [
    eq(leads.projectId, project.id),
    inArray(leads.status, ["chot", "len_don"]),
    // Khách sỉ không vào hàng chờ chăm sóc — sếp tự giữ mối.
    ...(hideWholesaleCond(user) ? [hideWholesaleCond(user)!] : []),
  ];

  // Hàng chờ chia = đã đủ điều kiện resale, chưa gán ai.
  const queueBase = [...scopeConds, isNull(leads.resaleUserId), resaleEligibleCond()];

  // Lọc theo THÁNG chốt (qmon = "YYYY-MM") — giúp QL chia hàng chờ 4.000+ số theo từng
  // tháng thay vì chọn tay trong 100 dòng đầu. "" = mọi tháng.
  const qmon = /^\d{4}-\d{2}$/.test(f.qmon ?? "") ? f.qmon! : "";
  const monExpr = sql<string>`to_char(${leads.closedAt} at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM')`;
  const queueWhere = qmon
    ? and(...queueBase, sql`${monExpr} = ${qmon}`)
    : and(...queueBase);
  const QUEUE_LIMIT = 300;

  const [unassigned, resaleStaff, waitingR, queueTotalR, byMonth, bySource] =
    await Promise.all([
      // MỤC 11: hàng chờ resale = ĐÃ GIAO (delivered_at). MỤC 22: khách MỚI giao nổi lên
      // đầu (sắp theo delivered_at desc) — vừa nhận hàng là thấy ngay để chia, không bỏ sót.
      db.query.leads.findMany({
        where: queueWhere,
        orderBy: [desc(leads.deliveredAt), desc(leads.closedAt)],
        limit: QUEUE_LIMIT,
      }),
      getProjectResaleStaff(project.id),
      // Lead đã chốt nhưng CHƯA GIAO — chưa đủ điều kiện vào hàng chờ chăm sóc. Đếm để QL
      // biết còn bao nhiêu đơn đang chờ giao (giao xong là tự rơi vào hàng chờ chia).
      db
        .select({ n: count() })
        .from(leads)
        .where(and(...scopeConds, isNull(leads.resaleUserId), isNull(leads.deliveredAt))),
      // Tổng SỐ THẬT của hàng chờ (theo bộ lọc tháng đang chọn) — không bị chặn bởi limit.
      db.select({ n: count() }).from(leads).where(queueWhere),
      // Phân bổ hàng chờ theo tháng chốt — cho dropdown lọc + thấy tháng nào còn ứ.
      db
        .select({ mon: monExpr, n: count() })
        .from(leads)
        .where(and(...queueBase))
        .groupBy(monExpr)
        .orderBy(desc(monExpr)),
      // Nguồn data hàng chờ (theo bộ lọc tháng đang chọn): Nhanh / Import CSV / Webhook.
      db
        .select({
          nhanh: sql<number>`count(*) filter (where ${leads.sourceMeta}->>'nhanh_import' = 'true')::int`,
          importCsv: sql<number>`count(*) filter (where ${leads.sourceMeta}->>'imported' = 'true' and coalesce(${leads.sourceMeta}->>'nhanh_import','') <> 'true')::int`,
          webhook: sql<number>`count(*) filter (where coalesce(${leads.sourceMeta}->>'imported','') <> 'true')::int`,
        })
        .from(leads)
        .where(queueWhere),
    ]);
  const isManager = true;
  const waitingDelivery = Number(waitingR[0]?.n ?? 0);
  const queueTotal = Number(queueTotalR[0]?.n ?? 0);
  // Tổng mọi tháng (không theo bộ lọc) — cho nhãn option "Mọi tháng".
  const queueGrandTotal = byMonth.reduce((s, m) => s + Number(m.n), 0);
  const src = bySource[0] ?? { nhanh: 0, importCsv: 0, webhook: 0 };

  // Lọc ngày tạo / ngày giao làm trong JS trên tập đã scope (≤200 dòng)
  const fromD = dayStart(f.from);
  const toD = dayEnd(f.to);
  const dfromD = dayStart(f.dfrom);
  const dtoD = dayEnd(f.dto);

  // Lần import Nhanh gần nhất (từ cron hoặc thủ công) để hiển thị trên UI
  const lastImport = await db
    .select({ createdAt: shippingOrders.createdAt })
    .from(shippingOrders)
    .where(
      and(
        eq(shippingOrders.projectId, project.id),
        isNotNull(shippingOrders.nhanhOrderId),
        isNull(shippingOrders.createdBy),
        eq(shippingOrders.isMock, false),
      ),
    )
    .orderBy(desc(shippingOrders.createdAt))
    .limit(1);

  const [dueToday, list] = await Promise.all([
    db.query.leads.findMany({
      where: and(
        ...scopeConds,
        resaleVisibleCond(),
        lte(leads.resaleNextAt, endToday),
      ),
      orderBy: asc(leads.resaleNextAt),
      limit: 100,
    }),
    db.query.leads.findMany({
      where: and(...scopeConds, resaleVisibleCond()),
      orderBy: desc(leads.closedAt),
      limit: 200,
    }),
  ]);

  const listFiltered = list.filter((l) => {
    if (fromD && l.createdAt < fromD) return false;
    if (toD && l.createdAt > toD) return false;
    if (dfromD && (!l.deliveredAt || l.deliveredAt < dfromD)) return false;
    if (dtoD && (!l.deliveredAt || l.deliveredAt > dtoD)) return false;
    return true;
  });
  const dueIds = new Set(dueToday.map((l) => l.id));

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        className="mb-3 lg:flex-none"
        icon={HeartHandshake}
        title="Chăm sóc sau bán"
        description={heading}
      />

      {project.slug === NHANH_IMPORT_PROJECT_SLUG && (
        <div className="bg-card border-border mb-3 rounded-lg border p-3">
          <ImportNhanhSuccessButton
            lastSyncAt={lastImport[0]?.createdAt?.toISOString() ?? null}
          />
        </div>
      )}

      <div className="space-y-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
      {waitingDelivery > 0 && (
        <Link
          href="/reconcile"
          className="border-status-len-don/30 bg-status-len-don/8 text-status-len-don focus-visible:ring-ring/40 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors hover:brightness-95 focus-visible:ring-2 focus-visible:outline-none"
        >
          <Truck className="size-4 shrink-0" aria-hidden />
          <span>
            <b className="tabular-nums">{waitingDelivery}</b> đơn đã chốt{" "}
            <b>đang chờ giao</b> — chưa vào hàng chờ chăm sóc. Xem ở Đối soát COD →
          </span>
        </Link>
      )}

      {isManager && (
        <section className="space-y-2">
          {/* Card nguồn data + tổng số hàng chờ + lọc theo tháng — để QL chia số cho
              resale theo từng đợt thay vì bơi trong 4.000+ dòng. */}
          <div className="bg-card border-border rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Inbox className="text-status-len-don size-4" aria-hidden />
                <span className="text-sm font-semibold">
                  Hàng chờ chia{qmon ? ` · ${monthLabel(qmon)}` : ""}
                </span>
                <span className="bg-status-len-don/15 text-status-len-don rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums">
                  {queueTotal.toLocaleString("vi-VN")} số
                </span>
              </div>
              {/* Lọc theo tháng chốt — form GET, giữ server component */}
              <form method="GET" className="flex items-center gap-1.5">
                <select
                  name="qmon"
                  defaultValue={qmon}
                  className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
                  aria-label="Lọc hàng chờ theo tháng chốt"
                >
                  <option value="">Mọi tháng ({queueGrandTotal.toLocaleString("vi-VN")})</option>
                  {byMonth.map((m) => (
                    <option key={m.mon} value={m.mon}>
                      {monthLabel(m.mon)} ({Number(m.n).toLocaleString("vi-VN")})
                    </option>
                  ))}
                </select>
                <Button type="submit" size="sm" className="h-9 pointer-coarse:min-h-11">
                  Lọc
                </Button>
              </form>
            </div>
            {/* Nguồn data đến từ đâu */}
            <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
              <span className="border-border bg-muted/40 inline-flex items-center gap-1.5 rounded-md border px-2 py-1">
                <Database className="text-status-len-don size-3.5" aria-hidden />
                Nhanh.vn: <b className="tabular-nums">{src.nhanh.toLocaleString("vi-VN")}</b>
              </span>
              <span className="border-border bg-muted/40 inline-flex items-center gap-1.5 rounded-md border px-2 py-1">
                <Upload className="text-accent-warm size-3.5" aria-hidden />
                Import CSV: <b className="tabular-nums">{src.importCsv.toLocaleString("vi-VN")}</b>
              </span>
              <span className="border-border bg-muted/40 inline-flex items-center gap-1.5 rounded-md border px-2 py-1">
                <Webhook className="text-primary size-3.5" aria-hidden />
                Webhook/Landing: <b className="tabular-nums">{src.webhook.toLocaleString("vi-VN")}</b>
              </span>
            </div>
            {queueTotal > unassigned.length && (
              <p className="text-muted-foreground mt-2 text-[11px]">
                Đang hiện {unassigned.length}/{queueTotal.toLocaleString("vi-VN")} số mới nhất.
                Lọc theo tháng để chia trọn từng đợt.
              </p>
            )}
          </div>

          <ResaleAssignClient
            leads={unassigned.map((l) => ({
              id: l.id,
              name: l.name,
              phone: l.phone,
              realValue: l.realValue ?? l.value,
              closedAt: (l.closedAt ?? l.updatedAt).toISOString(),
              resaleNote: l.resaleNote,
              nhanhImport:
                (l.sourceMeta as Record<string, unknown> | null)?.nhanh_import ===
                true,
              // MỤC 22: giao trong 3 ngày gần đây = khách MỚI nhận hàng → badge "Mới giao"
              freshDelivered:
                l.deliveredAt != null && l.deliveredAt.getTime() > freshCutoff,
            }))}
            resaleStaff={resaleStaff}
          />
        </section>
      )}

      {dueToday.length > 0 && (
        <section>
          <h2 className="text-accent-warm mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <CalendarClock className="size-4" aria-hidden />
            Hôm nay cần chăm ({dueToday.length})
          </h2>
          <div className="hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
            {dueToday.map((l) => (
              <ResaleRow key={l.id} lead={l} highlight />
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold">
          {isManager ? "Đã gán resale" : "Tất cả của tôi"} (
          {listFiltered.filter((l) => !dueIds.has(l.id)).length})
        </h2>
        {/* MỤC 17 — đảo số chăm sóc giữa 2 resale (QL/admin). */}
        {isManager && (
          <ResaleReassignClient
            leads={list
              .filter((l) => l.resaleUserId != null)
              .map((l) => ({
                id: l.id,
                name: l.name,
                phone: l.phone,
                realValue: l.realValue ?? l.value,
                resaleUserId: l.resaleUserId as number,
              }))}
            resaleStaff={resaleStaff}
          />
        )}
        <form
          method="GET"
          className="bg-card border-border mb-3 grid grid-cols-2 items-end gap-2 rounded-lg border p-3 sm:grid-cols-5"
        >
          <label className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-[11px]">Tạo từ</span>
            <DateField name="from" defaultValue={f.from ?? ""} className="w-[150px]" />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-[11px]">đến</span>
            <DateField name="to" defaultValue={f.to ?? ""} className="w-[150px]" />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-[11px]">Giao từ</span>
            <DateField name="dfrom" defaultValue={f.dfrom ?? ""} className="w-[150px]" />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-[11px]">đến</span>
            <DateField name="dto" defaultValue={f.dto ?? ""} className="w-[150px]" />
          </label>
          <Button type="submit" size="sm" className="h-9 pointer-coarse:min-h-11">
            Lọc
          </Button>
        </form>
        <div className="hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
          {listFiltered
            .filter((l) => !dueIds.has(l.id))
            .map((l) => (
              <ResaleRow key={l.id} lead={l} />
            ))}
          {listFiltered.length === 0 && (
            <EmptyState
              className="col-span-full"
              icon={Inbox}
              title="Chưa có lead nào"
              description="Chưa có lead chốt/lên đơn khớp bộ lọc để chăm sóc."
            />
          )}
        </div>
      </section>
      </div>
    </div>
  );
}
