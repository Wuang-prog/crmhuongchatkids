import Link from "next/link";
import { asc, count, desc, inArray } from "drizzle-orm";
import { ChevronRight, Download, Users } from "lucide-react";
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
import { Pagination } from "@/components/pagination";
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

  // Đếm điều kiện đang bật để (a) hiện số trên nút "Xóa lọc", (b) tự bung khối nâng cao
  // khi có lọc nâng cao đang áp — nếu không người dùng sẽ tưởng danh sách bị thiếu lead.
  const advancedKeys = [f.assigned, f.act, f.sort, f.from, f.to, f.dfrom, f.dto];
  const advancedCount = advancedKeys.filter(Boolean).length;
  const advancedOn = advancedCount > 0;
  const activeCount = advancedCount + [f.q, f.status].filter(Boolean).length;

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        className="mb-3 lg:flex-none"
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

      {/* Khối lọc GẤP LẠI. Trước đây 9 control luôn bung, ngốn ~180px desktop và 320px
          (38% màn) trên điện thoại — sale phải cuộn qua cả rừng ô trống mới thấy lead
          đầu tiên. Nay hàng đầu chỉ giữ 2 thứ dùng mỗi ngày (tìm SĐT/tên + trạng thái),
          phần còn lại nằm trong <details> — HTML thuần nên vẫn là server component,
          không cần JS. Tự MỞ SẴN khi đang có lọc nâng cao (không giấu mất bộ lọc đang
          áp), kèm số đếm để biết có bao nhiêu điều kiện đang bật. */}
      <form
        method="GET"
        className="bg-card border-border mb-3 rounded-lg border p-2.5 lg:flex-none"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Input
            name="q"
            defaultValue={f.q ?? ""}
            placeholder="Tìm SĐT / tên khách…"
            className="h-9 min-w-0 flex-1 pointer-coarse:h-11"
          />
          <select
            name="status"
            defaultValue={f.status ?? ""}
            className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
            aria-label="Trạng thái"
          >
            <option value="">Mọi trạng thái</option>
            {LEAD_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_META[s].label}
              </option>
            ))}
          </select>
          <Button type="submit" size="sm" className="pointer-coarse:h-11">
            Lọc
          </Button>
          {activeCount > 0 && (
            <Button asChild variant="ghost" size="sm" className="pointer-coarse:h-11">
              <Link href="/leads">Xóa lọc ({activeCount})</Link>
            </Button>
          )}
        </div>

        <details open={advancedOn} className="group mt-0">
          <summary className="text-muted-foreground hover:text-foreground marker:content-none mt-2 inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium select-none">
            <ChevronRight
              className="size-3.5 transition-transform duration-150 group-open:rotate-90"
              aria-hidden
            />
            Lọc nâng cao
            {advancedCount > 0 && (
              <span className="bg-primary/15 text-primary ml-0.5 rounded-full px-1.5 py-px text-[10px] tabular-nums">
                {advancedCount}
              </span>
            )}
          </summary>
          <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-6">
            <select
              name="assigned"
              defaultValue={f.assigned ?? ""}
              className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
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
              className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
              aria-label="Hoạt động"
            >
              <option value="">Mọi hoạt động</option>
              <option value="none">Chưa có hoạt động</option>
              <option value="touched">Đã có hoạt động</option>
            </select>
            <select
              name="sort"
              defaultValue={f.sort ?? ""}
              className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
              aria-label="Sắp xếp"
            >
              <option value="">Mới nhất trước</option>
              <option value="oldest">Cũ nhất trước</option>
              <option value="value">Giá trị cao trước</option>
            </select>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">Tạo từ</span>
              <DateField name="from" defaultValue={f.from ?? ""} />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">Tạo đến</span>
              <DateField name="to" defaultValue={f.to ?? ""} />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">Giao từ</span>
              <DateField name="dfrom" defaultValue={f.dfrom ?? ""} />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">Giao đến</span>
              <DateField name="dto" defaultValue={f.dto ?? ""} />
            </label>
          </div>
        </details>
      </form>

      <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
        <LeadsTable
          rows={tableRows}
          isAdmin={user.role === "admin"}
          canRecall={user.role === "admin" || user.role === "ql"}
          telesales={telesales}
        />
      </div>

      <Pagination
        className="lg:flex-none"
        page={page}
        totalPages={totalPages}
        hrefFor={(p) => `/leads?${qs ? `${qs}&` : ""}page=${p}`}
      />
    </div>
  );
}
