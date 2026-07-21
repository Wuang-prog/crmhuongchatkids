import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectStaff, getSelectedProject, requireRolePage } from "@/lib/scope";
import { findDuplicateSuspects, isValidVnPhone } from "@/lib/lead-quality";
import { QueueClient } from "./queue-client";

export const metadata = { title: "Hàng chờ chưa chia · HC CRM" };

export default async function QueuePage() {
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

  const [rows, telesales] = await Promise.all([
    db.query.leads.findMany({
      where: and(eq(leads.projectId, project.id), eq(leads.status, "cho_chia")),
      orderBy: desc(leads.createdAt),
      limit: 200,
    }),
    getProjectStaff(project.id),
  ]);

  const dupMap = findDuplicateSuspects(
    rows.map((l) => ({
      id: l.id,
      name: l.name,
      phone: l.phone,
      createdAt: l.createdAt.toISOString(),
    })),
  );

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4">
        <h1 className="font-heading text-xl font-semibold">
          Hàng chờ chưa chia
        </h1>
        <p className="text-muted-foreground mt-0.5 text-sm">
          {project.name} · {rows.length} lead đang chờ
          {rows.length === 200 && " (hiển thị 200 mới nhất)"}
        </p>
      </div>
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
  );
}
