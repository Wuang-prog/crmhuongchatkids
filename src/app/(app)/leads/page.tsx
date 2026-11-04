import Link from "next/link";
import { asc, count, desc, inArray } from "drizzle-orm";
import { ChevronRight, Download, SlidersHorizontal, Users } from "lucide-react";
import { db } from "@/db";
import { leads, shippingOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  andAll,
  buildLeadConditions,
  DATE_FIELD_LABEL,
  filtersToQueryString,
  isQuickFilter,
  QUICK_FILTERS,
  QUICK_FILTER_KEYS,
  statusList,
  type LeadFilters,
  type QuickFilterKey,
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
import { CreateLeadDialog } from "./create-lead-dialog";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/date-field";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { LeadsTable, type LeadRow } from "./leads-table";
import { NoProject } from "@/components/no-project";
import { NHAN_SAN } from "@/lib/nhan-khach";
import { HANG_KHACH_LOC } from "@/lib/hang-khach";
import { thongKeMuaTheoLead } from "@/lib/ho-so-khach";
import { xemTienLead, xemToanBoDon } from "@/lib/pham-vi-don";

export const metadata = { title: "Danh sách lead · Hương Chất Kids - CRM" };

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
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const f = await searchParams;
  const page = Math.max(1, Number(f.page) || 1);
  const conds = buildLeadConditions(project.id, f, user);
  const orderBy =
    f.sort === "oldest"
      ? asc(leads.createdAt)
      : f.sort === "value" && xemToanBoDon(user)
        ? desc(leads.value)
        : desc(leads.createdAt);

  // Số trên mỗi thẻ lọc nhanh — QL nhìn là biết chỗ nào đang ứ việc mà không phải bấm
  // thử từng cái. Đếm trong CÙNG project, độc lập với bộ lọc đang áp.
  const quickCounts = await Promise.all(
    QUICK_FILTER_KEYS.map(async (k) => {
      const [r] = await db
        .select({ n: count() })
        .from(leads)
        .where(andAll(buildLeadConditions(project.id, { quick: k }, user)));
      return [k, Number(r?.n ?? 0)] as const;
    }),
  );
  const quickMap = new Map(quickCounts);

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
  // + hạng khách tính LIVE từ đơn (18/09/2026) — cùng nguồn với trang chi tiết.
  const [interactions, thongKe] = await Promise.all([
    getLeadInteractions(leadIds, user),
    thongKeMuaTheoLead(leadIds, user),
  ]);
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
    // Đã chốt thì hiện GIÁ TRỊ THẬT (sale sửa lại lúc chốt), chưa chốt mới lấy giá dự
    // kiến. Trước đây luôn lấy l.value nên cộng cột này ra số KHÁC hẳn báo cáo/doanh thu.
    // 28/09/2026: người chia data (QL) chỉ thấy tên + SĐT — tiền chỉ khi là khách mình giữ.
    value: xemTienLead(user, l) ? (l.realValue ?? l.value ?? null) : null,
    status: l.status,
    assigneeName: l.assignee?.displayName ?? null,
    createdAt: l.createdAt.toISOString(),
    assignedAt: l.assignedAt ? l.assignedAt.toISOString() : null,
    deliveredAt: l.deliveredAt ? l.deliveredAt.toISOString() : null,
    returning: Boolean(
      (l.sourceMeta as Record<string, unknown> | null)?.returning,
    ),
    capiSent: l.capiPurchaseSent,
    hasShipping: shipSet.has(l.id),
    interaction: interactions.get(l.id),
    invalidPhone: !isValidVnPhone(l.phone),
    dupOf: dupMap.get(l.id) ?? null,
    hang: thongKe.get(l.id)?.hang ?? null,
    tongMua: l.tongMua,
    hangTvGhiDe: l.hangTvGhiDe,
  }));

  // Đếm điều kiện đang bật để (a) hiện số trên nút "Xóa lọc", (b) tự bung khối nâng cao
  // khi có lọc nâng cao đang áp — nếu không người dùng sẽ tưởng danh sách bị thiếu lead.
  const statusChon = statusList(f.status);
  const advancedKeys = [
    f.assigned,
    f.act,
    f.src,
    f.nhan,
    f.hang,
    f.sort,
    f.from,
    f.to,
    f.dfrom,
    f.dto,
  ];
  const advancedCount = advancedKeys.filter(Boolean).length + statusChon.length;
  const advancedOn = advancedCount > 0;
  const activeCount =
    advancedCount + [f.q, f.quick].filter(Boolean).length;

  const csvHref = `/api/export/leads?project=${project.id}${qs ? `&${qs}` : ""}`;
  const chipCls = (dang: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors pointer-coarse:min-h-11 ${
      dang
        ? "border-primary bg-primary text-primary-foreground"
        : "border-border bg-card text-muted-foreground hover:text-foreground"
    }`;
  // Thẻ lọc nhanh: 1 cú bấm ra đúng nhóm việc, kèm số lượng để thấy chỗ đang ứ. Là
  // <Link> chứ không phải nút JS — giữ trang là server component, bấm xong URL chia sẻ
  // được. Dựng 1 lần, dùng cho CẢ hàng chip desktop lẫn khối gấp trên mobile.
  const quickChips = (
    <>
      <Link
        href="/leads"
        aria-current={!f.quick && !f.status ? "page" : undefined}
        className={chipCls(!f.quick && !f.status)}
      >
        Tất cả
      </Link>
      {QUICK_FILTER_KEYS.map((k) => (
        <Link
          key={k}
          href={`/leads?quick=${k}`}
          title={QUICK_FILTERS[k].hint}
          aria-current={f.quick === k ? "page" : undefined}
          className={chipCls(f.quick === k)}
        >
          {QUICK_FILTERS[k].label}
          <span className="tabular-nums opacity-80">{quickMap.get(k) ?? 0}</span>
        </Link>
      ))}
    </>
  );

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        className="mb-3 lg:flex-none"
        icon={Users}
        title="Danh sách lead"
        description={`${project.name} · ${total} lead khớp bộ lọc`}
        actions={
          <div className="flex items-center gap-2">
            {/* THÊM SỐ BẰNG TAY — khách giới thiệu / gọi thẳng. Trước 26/08/2026 loại
                khách này không có chỗ nhập nên thường bị mất. */}
            <CreateLeadDialog
              projectId={project.id}
              staff={telesales}
              /* Trang này đã chặn chỉ admin/QL vào (requireRolePage ở trên) nên
                 người mở luôn có quyền giao số. */
              canAssign
            />
            {/* Mobile: nút CSV nằm trong khối "Lọc" gấp lại bên dưới (mỗi nút ở đầu trang
                đẩy lead đầu tiên xuống dưới màn 1 — sale phải cuộn mới thấy việc). */}
            <Button
              asChild
              variant="outline"
              size="sm"
              className="hidden pointer-coarse:h-11 md:inline-flex"
            >
              <a href={csvHref}>
                <Download />
                Tải Excel
              </a>
            </Button>
          </div>
        }
      />

      {/* Khối lọc GẤP LẠI. Trước đây 9 control luôn bung, ngốn ~180px desktop và 320px
          (38% màn) trên điện thoại — sale phải cuộn qua cả rừng ô trống mới thấy lead
          đầu tiên. Nay hàng đầu chỉ giữ 2 thứ dùng mỗi ngày (tìm SĐT/tên + trạng thái),
          phần còn lại nằm trong <details> — HTML thuần nên vẫn là server component,
          không cần JS. Tự MỞ SẴN khi đang có lọc nâng cao (không giấu mất bộ lọc đang
          áp), kèm số đếm để biết có bao nhiêu điều kiện đang bật. */}
      {/* MOBILE: 8 chip lọc + nút CSV chiếm ~1000px, đẩy lead đầu tiên xuống dưới màn
          1 — gấp hết vào 1 nút "Lọc". <details> HTML thuần nên trang vẫn là server
          component, không cần JS.
          05/08/2026 — BỎ luật "tự mở khi đang áp lọc nhanh". Luật đó nhắm đúng ý (đừng
          giấu bộ lọc vừa bấm) nhưng lại nổ ĐÚNG lúc tệ nhất: người dùng bấm thẻ cảnh báo
          trên dashboard sang đây là để XEM LEAD, thế mà mở ra gặp một màn hình toàn chip
          lọc, phải cuộn ~1000px mới thấy lead đầu tiên (đo trên iPhone 390px). Mà bộ lọc
          đang áp KHÔNG hề bị giấu — tên nó nằm ngay trên dòng "Lọc" ở summary. Đóng sẵn
          thì lead hiện ngay, vẫn biết đang lọc gì, muốn đổi thì bấm một cái. */}
      <details className="hc-panel group mb-2 p-2 md:hidden">
        <summary className="marker:content-none flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium select-none pointer-coarse:min-h-11">
          <SlidersHorizontal className="text-primary size-4" aria-hidden />
          Lọc
          {f.quick && (
            <span className="bg-primary/15 text-primary rounded-full px-1.5 py-px text-[11px]">
              {QUICK_FILTERS[f.quick as QuickFilterKey]?.label}
            </span>
          )}
          <ChevronRight
            className="text-muted-foreground ml-auto size-4 transition-transform duration-150 group-open:rotate-90"
            aria-hidden
          />
        </summary>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {quickChips}
          <a
            href={csvHref}
            className="border-border bg-card text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors pointer-coarse:min-h-11"
          >
            <Download className="size-3.5" aria-hidden />
            Tải Excel
          </a>
        </div>
      </details>

      <div className="mb-2 hidden flex-wrap gap-1.5 md:flex lg:flex-none">
        {quickChips}
      </div>

      <form
        method="GET"
          className="hc-panel mb-3 p-2.5 lg:flex-none"
      >
        {isQuickFilter(f.quick) && <input type="hidden" name="quick" value={f.quick} />}
        <div className="flex flex-wrap items-center gap-2">
          <Input
            name="q"
            defaultValue={f.q ?? ""}
            placeholder="Tìm SĐT / tên khách…"
            className="h-9 min-w-0 flex-1 pointer-coarse:h-11"
          />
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
          {/* Trạng thái: chọn NHIỀU cái một lúc (vd Chốt + Lên đơn). Dùng checkbox ẩn +
              label để vẫn là form GET thuần, không cần JS. */}
          <fieldset className="mt-2">
            <legend className="text-muted-foreground mb-1 text-[11px]">Trạng thái</legend>
            <div className="flex flex-wrap gap-1.5">
              {LEAD_STATUSES.map((s) => (
                <label
                  key={s}
                  className="border-border bg-card text-muted-foreground hover:text-foreground has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground inline-flex cursor-pointer items-center rounded-full border px-3 py-1.5 text-xs font-medium transition-colors pointer-coarse:min-h-11"
                >
                  <input
                    type="checkbox"
                    name="status"
                    value={s}
                    defaultChecked={statusChon.includes(s)}
                    className="sr-only"
                  />
                  {STATUS_META[s].label}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-6">
            <select
              name="assigned"
              defaultValue={f.assigned ?? ""}
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] transition-colors hover:border-foreground/20 focus-visible:ring-3 focus-visible:outline-none pointer-coarse:h-11"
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
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] transition-colors hover:border-foreground/20 focus-visible:ring-3 focus-visible:outline-none pointer-coarse:h-11"
              aria-label="Hoạt động"
            >
              <option value="">Mọi hoạt động</option>
              <option value="none">Chưa có hoạt động</option>
              <option value="touched">Đã có hoạt động</option>
            </select>
            {/* Nguồn lead — đơn NHẬP TỪ NHANH là khách TỰ MUA, không qua telesale. Tách
                ra để soi đúng lead landing, và để link từ /reports/speed mở ra đúng nhóm
                mà báo cáo đó đang tính. ⚠️ "landing" GỒM cả lead nạp từ CSV Sheet cũ
                (`import_source = 'sheet'`): đó là lead quảng cáo thật thời còn ghi Sheet,
                không phải khách tự mua — xem `lead-source.ts`. */}
            <select
              name="src"
              defaultValue={f.src ?? ""}
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] transition-colors hover:border-foreground/20 focus-visible:ring-3 focus-visible:outline-none pointer-coarse:h-11"
              aria-label="Nguồn lead"
            >
              <option value="">Mọi nguồn</option>
              <option value="landing">Chỉ lead landing</option>
              <option value="import">Chỉ đơn nhập từ Nhanh</option>
            </select>
            {/* THẺ KHÁCH (14/09/2026) — cùng bộ nhãn với hộp thư và chi tiết lead. */}
            <select
              name="nhan"
              defaultValue={f.nhan ?? ""}
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] transition-colors hover:border-foreground/20 focus-visible:ring-3 focus-visible:outline-none pointer-coarse:h-11"
              aria-label="Thẻ khách"
            >
              <option value="">Mọi thẻ</option>
              {NHAN_SAN.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            {/* HẠNG KHÁCH (18/09/2026) — theo đơn Nhanh thật, xem lib/hang-khach.ts. */}
            <select
              name="hang"
              defaultValue={f.hang ?? ""}
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] transition-colors hover:border-foreground/20 focus-visible:ring-3 focus-visible:outline-none pointer-coarse:h-11"
              aria-label="Hạng khách"
            >
              <option value="">Mọi hạng khách</option>
              {HANG_KHACH_LOC.map((h) => (
                <option key={h.value} value={h.value}>
                  {h.label}
                </option>
              ))}
            </select>
            <select
              name="sort"
              defaultValue={f.sort ?? ""}
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] transition-colors hover:border-foreground/20 focus-visible:ring-3 focus-visible:outline-none pointer-coarse:h-11"
              aria-label="Sắp xếp"
            >
              <option value="">Mới nhất trước</option>
              <option value="oldest">Cũ nhất trước</option>
              <option value="value">Giá trị cao trước</option>
            </select>
            {/* Một cặp từ/đến dùng chung, chọn ÁP VÀO loại ngày nào — thay vì mỗi loại
                ngày một cặp ô riêng (trước đây chỉ có ngày tạo + ngày giao). */}
            <select
              name="dtype"
              defaultValue={f.dtype ?? "tao"}
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 self-end rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] transition-colors hover:border-foreground/20 focus-visible:ring-3 focus-visible:outline-none pointer-coarse:h-11"
              aria-label="Lọc theo loại ngày"
            >
              {Object.entries(DATE_FIELD_LABEL).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">Từ ngày</span>
              <DateField name="from" defaultValue={f.from ?? ""} />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">Đến ngày</span>
              <DateField name="to" defaultValue={f.to ?? ""} />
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
          listQs={qs}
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
