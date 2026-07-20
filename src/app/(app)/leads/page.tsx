import Link from "next/link";
import { asc, count, desc } from "drizzle-orm";
import { Download } from "lucide-react";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  andAll,
  buildLeadConditions,
  filtersToQueryString,
  type LeadFilters,
} from "@/lib/lead-filters";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import {
  getProjectStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { LEAD_STATUSES, STATUS_META, StatusBadge } from "@/lib/status-meta";
import { ReturningBadge } from "@/app/(app)/queue/queue-client";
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

export const metadata = { title: "Danh sách lead · HC CRM" };

const PAGE_SIZE = 20;

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<LeadFilters>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <p className="text-muted-foreground">Chưa có project nào.</p>;
  }

  const f = await searchParams;
  const page = Math.max(1, Number(f.page) || 1);
  const conds = buildLeadConditions(project.id, f);
  const orderBy =
    f.sort === "oldest"
      ? asc(leads.createdAt)
      : f.sort === "value"
        ? desc(leads.value)
        : desc(leads.createdAt);

  const [rows, [{ total }], telesales] = await Promise.all([
    db.query.leads.findMany({
      where: andAll(conds),
      orderBy,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
      with: { assignee: { columns: { displayName: true } } },
    }),
    db.select({ total: count() }).from(leads).where(andAll(conds)),
    getProjectStaff(project.id, "telesale"),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = filtersToQueryString(f);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-heading text-xl font-semibold">Danh sách lead</h1>
          <p className="text-muted-foreground mt-0.5 text-sm">
            {project.name} · {total} lead khớp bộ lọc
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <a href={`/api/export/leads?project=${project.id}${qs ? `&${qs}` : ""}`}>
            <Download />
            Xuất CSV
          </a>
        </Button>
      </div>

      <form
        method="GET"
        className="bg-card border-border mb-4 grid grid-cols-2 gap-2 rounded-lg border p-3 md:grid-cols-4 lg:grid-cols-8"
      >
        <Input
          name="q"
          defaultValue={f.q ?? ""}
          placeholder="SĐT / tên"
          className="col-span-2 h-9"
        />
        <select
          name="status"
          defaultValue={f.status ?? ""}
          className="border-input bg-background h-9 rounded-md border px-2 text-sm"
          aria-label="Trạng thái"
        >
          <option value="">Mọi trạng thái</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_META[s].label}
            </option>
          ))}
        </select>
        <select
          name="assigned"
          defaultValue={f.assigned ?? ""}
          className="border-input bg-background h-9 rounded-md border px-2 text-sm"
          aria-label="Người được gán"
        >
          <option value="">Mọi người gán</option>
          <option value="none">Chưa gán</option>
          {telesales.map((t) => (
            <option key={t.id} value={t.id}>
              {t.displayName}
            </option>
          ))}
        </select>
        <label className="col-span-1 flex flex-col gap-0.5">
          <span className="text-muted-foreground text-[11px]">Tạo từ</span>
          <Input type="date" name="from" defaultValue={f.from ?? ""} className="h-9" />
        </label>
        <label className="col-span-1 flex flex-col gap-0.5">
          <span className="text-muted-foreground text-[11px]">đến</span>
          <Input type="date" name="to" defaultValue={f.to ?? ""} className="h-9" />
        </label>
        <label className="col-span-1 flex flex-col gap-0.5">
          <span className="text-muted-foreground text-[11px]">Giao từ</span>
          <Input type="date" name="dfrom" defaultValue={f.dfrom ?? ""} className="h-9" />
        </label>
        <label className="col-span-1 flex flex-col gap-0.5">
          <span className="text-muted-foreground text-[11px]">đến</span>
          <Input type="date" name="dto" defaultValue={f.dto ?? ""} className="h-9" />
        </label>
        <select
          name="sort"
          defaultValue={f.sort ?? ""}
          className="border-input bg-background h-9 rounded-md border px-2 text-sm"
          aria-label="Sắp xếp"
        >
          <option value="">Mới nhất trước</option>
          <option value="oldest">Cũ nhất trước</option>
          <option value="value">Giá trị cao trước</option>
        </select>
        <div className="col-span-2 flex gap-2 md:col-span-3 lg:col-span-7 lg:justify-end">
          <Button type="submit" size="sm">
            Lọc
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/leads">Xóa lọc</Link>
          </Button>
        </div>
      </form>

      <div className="border-border overflow-x-auto rounded-lg border">
        <Table className="min-w-[860px]">
          <TableHeader>
            <TableRow>
              <TableHead>Khách</TableHead>
              <TableHead>SĐT</TableHead>
              <TableHead>Sản phẩm</TableHead>
              <TableHead className="text-right">Giá trị</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead>Người gán</TableHead>
              <TableHead>Tạo lúc</TableHead>
              <TableHead>Ngày giao</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-muted-foreground h-24 text-center">
                  Không có lead nào khớp bộ lọc.
                </TableCell>
              </TableRow>
            )}
            {rows.map((l) => (
              <TableRow key={l.id}>
                <TableCell>
                  <Link
                    href={`/lead/${l.id}`}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {l.name}
                  </Link>{" "}
                  {Boolean(
                    (l.sourceMeta as Record<string, unknown> | null)?.returning,
                  ) && <ReturningBadge />}
                </TableCell>
                <TableCell className="font-mono">{l.phone}</TableCell>
                <TableCell className="max-w-40 truncate">
                  {l.product ?? "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(l.value)}
                </TableCell>
                <TableCell>
                  <StatusBadge status={l.status} />
                </TableCell>
                <TableCell>{l.assignee?.displayName ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {formatDateTime(l.createdAt)}
                </TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {formatDate(l.deliveredAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-1">
          {Array.from({ length: totalPages }, (_, i) => i + 1)
            .filter(
              (p) => p === 1 || p === totalPages || Math.abs(p - page) <= 2,
            )
            .map((p, idx, arr) => (
              <span key={p} className="flex items-center gap-1">
                {idx > 0 && arr[idx - 1] !== p - 1 && (
                  <span className="text-muted-foreground px-1">…</span>
                )}
                <Button
                  asChild
                  size="sm"
                  variant={p === page ? "default" : "ghost"}
                >
                  <Link href={`/leads?${qs ? `${qs}&` : ""}page=${p}`}>{p}</Link>
                </Button>
              </span>
            ))}
        </div>
      )}
    </div>
  );
}
