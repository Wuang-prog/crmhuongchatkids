import { and, desc, eq } from "drizzle-orm";
import { SquareKanban } from "lucide-react";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectStaff, getSelectedProject, requireRolePage } from "@/lib/scope";
import { getLeadInteractions } from "@/lib/lead-interactions";
import { hideWholesaleCond } from "@/lib/wholesale";
import { PageHeader } from "@/components/page-header";
import { BoardClient, type BoardLead } from "./board-client";

export const metadata = { title: "Kanban · HC CRM" };

const BOARD_LIMIT = 300;

export default async function BoardPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <p className="text-muted-foreground">Chưa có project nào.</p>;
  }

  const [rows, telesales] = await Promise.all([
    db.query.leads.findMany({
      where: and(eq(leads.projectId, project.id), hideWholesaleCond(user)),
      orderBy: desc(leads.createdAt),
      limit: BOARD_LIMIT,
      with: { assignee: { columns: { id: true, displayName: true } } },
    }),
    getProjectStaff(project.id),
  ]);

  const interactions = await getLeadInteractions(rows.map((l) => l.id));
  const boardLeads: BoardLead[] = rows.map((l) => ({
    id: l.id,
    name: l.name,
    phone: l.phone,
    value: l.value,
    status: l.status,
    assigneeName: l.assignee?.displayName ?? null,
    createdAt: l.createdAt.toISOString(),
    returning: Boolean(
      (l.sourceMeta as Record<string, unknown> | null)?.returning,
    ),
    interaction: interactions.get(l.id),
  }));

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        icon={SquareKanban}
        title="Kanban"
        description={
          <>
            {project.name} · kéo thẻ bằng nút ⠿ để đổi trạng thái
            {rows.length === BOARD_LIMIT &&
              ` · hiển thị ${BOARD_LIMIT} lead gần nhất`}
          </>
        }
        className="mb-3 lg:flex-none"
      />
      <div className="lg:min-h-0 lg:flex-1">
        <BoardClient
          leads={boardLeads}
          telesales={telesales}
          canRecall={user.role === "admin" || user.role === "ql"}
        />
      </div>
    </div>
  );
}
