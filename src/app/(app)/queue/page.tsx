import { and, count, desc, eq } from "drizzle-orm";
import { Inbox } from "lucide-react";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectStaff, getSelectedProject, requireRolePage } from "@/lib/scope";
import { findDuplicateSuspects, isValidVnPhone } from "@/lib/lead-quality";
import { hideWholesaleCond } from "@/lib/wholesale";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { QueueClient } from "./queue-client";

export const metadata = { title: "Hàng chờ chưa chia · HC CRM" };

const PAGE_SIZE = 24;

export default async function QueuePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);

  if (!project) {
    return (
      <p className="text-muted-foreground">
        Chưa có project nào. Tạo project ở mục Project &amp; webhook.
      </p>
    );
  }

  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const where = and(
    eq(leads.projectId, project.id),
    eq(leads.status, "cho_chia"),
    hideWholesaleCond(user),
  );

  const [rows, [{ total }], telesales] = await Promise.all([
    db.query.leads.findMany({
      where,
      orderBy: desc(leads.createdAt),
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    }),
    db.select({ total: count() }).from(leads).where(where),
    getProjectStaff(project.id),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const dupMap = findDuplicateSuspects(
    rows.map((l) => ({
      id: l.id,
      name: l.name,
      phone: l.phone,
      createdAt: l.createdAt.toISOString(),
    })),
  );

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        className="mb-3 lg:flex-none"
        icon={Inbox}
        title="Hàng chờ chưa chia"
        description={`${project.name} · ${total} lead đang chờ`}
      />
      <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
      <QueueClient
        leads={rows.map((l) => ({
          id: l.id,
          name: l.name,
          phone: l.phone,
          product: l.product,
          qty: l.qty,
          value: l.value,
          createdAt: l.createdAt.toISOString(),
          returning: Boolean(
            (l.sourceMeta as Record<string, unknown> | null)?.returning,
          ),
          invalidPhone: !isValidVnPhone(l.phone),
          dupOf: dupMap.get(l.id) ?? null,
        }))}
        telesales={telesales}
        currentUser={{ id: user.id, displayName: user.displayName }}
      />
      </div>
      <Pagination
        className="lg:flex-none"
        page={page}
        totalPages={totalPages}
        hrefFor={(p) => `/queue?page=${p}`}
      />
    </div>
  );
}
