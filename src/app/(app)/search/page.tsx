import Link from "next/link";
import { and, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { Search, SearchX } from "lucide-react";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/lib/status-meta";
import { PageHeader } from "@/components/page-header";
import { PhoneChip } from "@/components/phone-chip";
import { EmptyState } from "@/components/empty-state";

export const metadata = { title: "Tìm kiếm · HC CRM" };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await requireUser();
  const { q } = await searchParams;
  const query = (q ?? "").trim();

  let rows: Awaited<ReturnType<typeof db.query.leads.findMany>> = [];
  if (query.length >= 2) {
    const text = `%${query}%`;
    const match = or(ilike(leads.phone, text), ilike(leads.name, text))!;

    if (user.role === "admin") {
      rows = await db.query.leads.findMany({
        where: match,
        orderBy: desc(leads.createdAt),
        limit: 50,
        with: { project: { columns: { name: true } } },
      });
    } else {
      const memberIds = await getMemberProjectIds(user.id);
      const inMembers =
        memberIds.length > 0
          ? inArray(leads.projectId, memberIds)
          : eq(leads.id, -1);
      const scope =
        user.role === "ql"
          ? inMembers
          : // sale: lead mình gọi HOẶC mình chăm, trong project mình là member
            and(
              or(eq(leads.assignedTo, user.id), eq(leads.resaleUserId, user.id))!,
              inMembers,
            )!;
      rows = await db.query.leads.findMany({
        where: and(match, scope),
        orderBy: desc(leads.createdAt),
        limit: 50,
        with: { project: { columns: { name: true } } },
      });
    }
  }

  return (
    <div className="lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        className="mb-4"
        icon={Search}
        title={<>Tìm kiếm{query && <> · “{query}”</>}</>}
      />

      {query.length < 2 ? (
        <EmptyState
          icon={Search}
          title="Nhập từ khóa để tìm"
          description="Nhập tối thiểu 2 ký tự (SĐT hoặc tên khách) vào ô tìm trên cùng."
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Không tìm thấy lead nào"
          description="Bạn chỉ tìm được trong phạm vi lead mình có quyền xem."
        />
      ) : (
        <ul className="hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(300px,1fr))]">
          {rows.map((l) => (
            <li key={l.id}>
              <Link
                href={`/lead/${l.id}`}
                className="bg-card border-border hover:border-primary/40 focus-visible:ring-ring/40 hc-lift block h-full rounded-lg border p-3 transition-colors focus-visible:ring-2 focus-visible:outline-none"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium">{l.name}</span>
                  <StatusBadge status={l.status} />
                  <span className="text-muted-foreground ml-auto text-xs">
                    {(l as unknown as { project: { name: string } }).project.name}
                  </span>
                </div>
                <PhoneChip phone={l.phone} className="mt-0.5" />
                <p className="text-muted-foreground mt-0.5 text-xs tabular-nums">
                  {formatMoney(l.value)} · {formatDateTime(l.createdAt)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
