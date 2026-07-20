import Link from "next/link";
import { and, asc, desc, eq, inArray, isNull, lte } from "drizzle-orm";
import { CalendarClock } from "lucide-react";
import { db } from "@/db";
import { leads, type Lead } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import {
  getProjectStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/lib/status-meta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResaleAssignClient } from "./resale-assign-client";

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
      className={
        "bg-card border-border hover:border-primary/40 block rounded-lg border p-3 transition-colors" +
        (highlight ? " border-status-hen-lai/50" : "")
      }
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{lead.name}</span>
        <StatusBadge status={lead.status} />
      </div>
      <p className="text-muted-foreground mt-0.5 font-mono text-sm">
        {lead.phone}
      </p>
      <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
        <span>Chốt: {formatMoney(lead.realValue ?? lead.value)}</span>
        <span>Giao: {formatDate(lead.deliveredAt)}</span>
        {lead.resaleNextAt && (
          <span
            className={
              highlight ? "text-status-hen-lai font-medium" : undefined
            }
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
  requireRolePage(user, ["admin", "ql", "resale"]);
  const f = await searchParams;
  const isManager = user.role === "admin" || user.role === "ql";

  const endToday = new Date();
  endToday.setHours(23, 59, 59, 999);

  let scopeConds;
  let unassigned: Lead[] = [];
  let resaleStaff: { id: number; displayName: string }[] = [];
  let heading = "";

  if (isManager) {
    const { project } = await getSelectedProject(user);
    if (!project) {
      return <p className="text-muted-foreground">Chưa có project nào.</p>;
    }
    heading = project.name;
    scopeConds = [
      eq(leads.projectId, project.id),
      inArray(leads.status, ["chot", "len_don"]),
    ];
    [unassigned, resaleStaff] = await Promise.all([
      db.query.leads.findMany({
        where: and(...scopeConds, isNull(leads.resaleUserId)),
        orderBy: desc(leads.closedAt),
        limit: 100,
      }),
      getProjectStaff(project.id, "resale"),
    ]);
  } else {
    const memberIds = await getMemberProjectIds(user.id);
    heading = "Số chốt được giao cho tôi";
    scopeConds = [
      eq(leads.resaleUserId, user.id),
      inArray(leads.status, ["chot", "len_don"]),
      ...(memberIds.length > 0 ? [inArray(leads.projectId, memberIds)] : [eq(leads.id, -1)]),
    ];
  }

  // Lọc ngày tạo / ngày giao làm trong JS trên tập đã scope (≤200 dòng)
  const fromD = dayStart(f.from);
  const toD = dayEnd(f.to);
  const dfromD = dayStart(f.dfrom);
  const dtoD = dayEnd(f.dto);

  const [dueToday, list] = await Promise.all([
    db.query.leads.findMany({
      where: and(...scopeConds, lte(leads.resaleNextAt, endToday)),
      orderBy: asc(leads.resaleNextAt),
      limit: 100,
    }),
    db.query.leads.findMany({
      where: and(...scopeConds),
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
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="font-heading text-xl font-semibold">
          Chăm sóc sau bán
        </h1>
        <p className="text-muted-foreground mt-0.5 text-sm">{heading}</p>
      </div>

      {isManager && (
        <ResaleAssignClient
          leads={unassigned.map((l) => ({
            id: l.id,
            name: l.name,
            phone: l.phone,
            realValue: l.realValue ?? l.value,
            closedAt: (l.closedAt ?? l.updatedAt).toISOString(),
          }))}
          resaleStaff={resaleStaff}
        />
      )}

      {dueToday.length > 0 && (
        <section>
          <h2 className="text-status-hen-lai mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <CalendarClock className="size-4" aria-hidden />
            Hôm nay cần chăm ({dueToday.length})
          </h2>
          <div className="space-y-2">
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
        <form
          method="GET"
          className="bg-card border-border mb-3 grid grid-cols-2 items-end gap-2 rounded-lg border p-3 sm:grid-cols-5"
        >
          <label className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-[11px]">Tạo từ</span>
            <Input type="date" name="from" defaultValue={f.from ?? ""} className="h-9" />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-[11px]">đến</span>
            <Input type="date" name="to" defaultValue={f.to ?? ""} className="h-9" />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-[11px]">Giao từ</span>
            <Input type="date" name="dfrom" defaultValue={f.dfrom ?? ""} className="h-9" />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-[11px]">đến</span>
            <Input type="date" name="dto" defaultValue={f.dto ?? ""} className="h-9" />
          </label>
          <Button type="submit" size="sm" className="h-9">
            Lọc
          </Button>
        </form>
        <div className="space-y-2">
          {listFiltered
            .filter((l) => !dueIds.has(l.id))
            .map((l) => (
              <ResaleRow key={l.id} lead={l} />
            ))}
          {listFiltered.length === 0 && (
            <p className="text-muted-foreground py-8 text-center text-sm">
              Chưa có lead nào.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
