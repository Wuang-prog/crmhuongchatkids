import Link from "next/link";
import { and, asc, count, desc, eq, inArray, isNull, isNotNull, lte } from "drizzle-orm";
import { CalendarClock, HeartHandshake, Inbox, Truck } from "lucide-react";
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

type Filters = { from?: string; to?: string; dfrom?: string; dto?: string };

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
  const [unassigned, resaleStaff, waitingR] = await Promise.all([
    // MỤC 11: hàng chờ resale = ĐÃ GIAO (delivered_at) hoặc chốt trước ngày cắt (grandfather)
    db.query.leads.findMany({
      where: and(...scopeConds, isNull(leads.resaleUserId), resaleEligibleCond()),
      orderBy: desc(leads.closedAt),
      limit: 100,
    }),
    getProjectResaleStaff(project.id),
    // Lead đã chốt nhưng CHƯA GIAO — chưa đủ điều kiện vào hàng chờ chăm sóc. Đếm để QL
    // biết còn bao nhiêu đơn đang chờ giao (giao xong là tự rơi vào hàng chờ chia).
    db
      .select({ n: count() })
      .from(leads)
      .where(
        and(
          ...scopeConds,
          isNull(leads.resaleUserId),
          isNull(leads.deliveredAt),
        ),
      ),
  ]);
  const isManager = true;
  const waitingDelivery = Number(waitingR[0]?.n ?? 0);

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
          }))}
          resaleStaff={resaleStaff}
        />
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
