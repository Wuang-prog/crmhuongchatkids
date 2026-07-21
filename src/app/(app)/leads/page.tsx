import Link from "next/link";
import { asc, count, desc, inArray } from "drizzle-orm";
import { Download, Users } from "lucide-react";
import { db } from "@/db";
import { leads, shippingOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  andAll,
  buildLeadConditions,
  filtersToQueryString,
  type LeadFilters,
} from "@/lib/lead-filters";
import {
  getProjectStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { LEAD_STATUSES, STATUS_META } from "@/lib/status-meta";
import { getLeadInteractions } from "@/lib/lead-interactions";
import { findDuplicateSuspects, isValidVnPhone } from "@/lib/lead-quality";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/date-field";
import { PageHeader } from "@/components/page-header";
import { LeadsTable, type LeadRow } from "./leads-table";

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
    getProjectStaff(project.id),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = filtersToQueryString(f);

  // Đơn giao của các lead trên trang — để cảnh báo khi admin xóa (không kéo cột
  // này vào query nóng; chỉ hỏi shipping cho đúng ~20 lead đang hiển thị).
  const leadIds = rows.map((r) => r.id);
  const shipRows = leadIds.length
    ? await db
        .selectDistinct({ leadId: shippingOrders.leadId })
        .from(shippingOrders)
        .where(inArray(shippingOrders.leadId, leadIds))
    : [];
  const shipSet = new Set(shipRows.map((s) => s.leadId));
  // Hoạt động gần nhất + note mới nhất cho ~20 lead đang hiển thị (chống gọi trùng/bỏ sót)
  const interactions = await getLeadInteractions(leadIds);
  // Nghi trùng (cùng tên + SĐT lệch 1-2 · ≤30 phút) trong trang đang hiển thị.
  const dupMap = findDuplicateSuspects(
    rows.map((l) => ({
      id: l.id,
      name: l.name,
      phone: l.phone,
      createdAt: l.createdAt.toISOString(),
    })),
  );
  const tableRows: LeadRow[] = rows.map((l) => ({
    id: l.id,
    name: l.name,
    phone: l.phone,
    product: l.product ?? null,
    value: l.value ?? null,
    status: l.status,
    assigneeName: l.assignee?.displayName ?? null,
    createdAt: l.createdAt.toISOString(),
    deliveredAt: l.deliveredAt ? l.deliveredAt.toISOString() : null,
    returning: Boolean(
      (l.sourceMeta as Record<string, unknown> | null)?.returning,
    ),
    capiSent: l.capiPurchaseSent,
    hasShipping: shipSet.has(l.id),
    interaction: interactions.get(l.id),
    invalidPhone: !isValidVnPhone(l.phone),
    dupOf: dupMap.get(l.id) ?? null,
  }));

  return (
    <div>
      <PageHeader
        className="mb-4"
        icon={Users}
        title="Danh sách lead"
        description={`${project.name} · ${total} lead khớp bộ lọc`}
        actions={
          <Button asChild variant="outline" size="sm" className="pointer-coarse:h-11">
            <a href={`/api/export/leads?project=${project.id}${qs ? `&${qs}` : ""}`}>
              <Download />
              Xuất CSV
            </a>
          </Button>
        }
      />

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
          className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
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
          className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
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
        <select
          name="act"
          defaultValue={f.act ?? ""}
          className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
          aria-label="Hoạt động"
        >
          <option value="">Mọi hoạt động</option>
          <option value="none">Chưa có hoạt động</option>
          <option value="touched">Đã có hoạt động</option>
        </select>
        <label className="col-span-1 flex flex-col gap-0.5">
          <span className="text-muted-foreground text-[11px]">Tạo từ</span>
          <DateField name="from" defaultValue={f.from ?? ""} className="w-[150px]" />
        </label>
        <label className="col-span-1 flex flex-col gap-0.5">
          <span className="text-muted-foreground text-[11px]">đến</span>
          <DateField name="to" defaultValue={f.to ?? ""} className="w-[150px]" />
        </label>
        <label className="col-span-1 flex flex-col gap-0.5">
          <span className="text-muted-foreground text-[11px]">Giao từ</span>
          <DateField name="dfrom" defaultValue={f.dfrom ?? ""} className="w-[150px]" />
        </label>
        <label className="col-span-1 flex flex-col gap-0.5">
          <span className="text-muted-foreground text-[11px]">đến</span>
          <DateField name="dto" defaultValue={f.dto ?? ""} className="w-[150px]" />
        </label>
        <select
          name="sort"
          defaultValue={f.sort ?? ""}
          className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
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

      <LeadsTable
        rows={tableRows}
        isAdmin={user.role === "admin"}
        canRecall={user.role === "admin" || user.role === "ql"}
        telesales={telesales}
      />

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
