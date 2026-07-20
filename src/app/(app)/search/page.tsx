import Link from "next/link";
import { and, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { SearchX } from "lucide-react";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/lib/status-meta";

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
      const scope =
        user.role === "ql"
          ? memberIds.length > 0
            ? inArray(leads.projectId, memberIds)
            : eq(leads.id, -1)
          : user.role === "telesale"
            ? and(
                eq(leads.assignedTo, user.id),
                memberIds.length > 0
                  ? inArray(leads.projectId, memberIds)
                  : eq(leads.id, -1),
              )!
            : and(
                eq(leads.resaleUserId, user.id),
                memberIds.length > 0
                  ? inArray(leads.projectId, memberIds)
                  : eq(leads.id, -1),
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
    <div className="mx-auto max-w-xl">
      <h1 className="font-heading mb-4 text-xl font-semibold">
        Tìm kiếm{query && <> · “{query}”</>}
      </h1>

      {query.length < 2 ? (
        <p className="text-muted-foreground text-sm">
          Nhập tối thiểu 2 ký tự (SĐT hoặc tên khách) vào ô tìm trên cùng.
        </p>
      ) : rows.length === 0 ? (
        <div className="border-border rounded-lg border border-dashed px-6 py-14 text-center">
          <SearchX className="text-muted-foreground/50 mx-auto size-9" aria-hidden />
          <p className="mt-3 font-medium">Không tìm thấy lead nào</p>
          <p className="text-muted-foreground mt-1 text-sm">
            Bạn chỉ tìm được trong phạm vi lead mình có quyền xem.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map((l) => (
            <li key={l.id}>
              <Link
                href={`/lead/${l.id}`}
                className="bg-card border-border hover:border-primary/40 block rounded-lg border p-3 transition-colors"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium">{l.name}</span>
                  <StatusBadge status={l.status} />
                  <span className="text-muted-foreground ml-auto text-xs">
                    {(l as unknown as { project: { name: string } }).project.name}
                  </span>
                </div>
                <p className="text-muted-foreground mt-0.5 font-mono text-sm">
                  {l.phone}
                </p>
                <p className="text-muted-foreground mt-0.5 text-xs">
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
