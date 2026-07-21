import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectStaff, getSelectedProject, requireRolePage } from "@/lib/scope";
import { getLeadInteractions } from "@/lib/lead-interactions";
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
      where: eq(leads.projectId, project.id),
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
    <div>
      <div className="mb-4">
        <h1 className="font-heading text-xl font-semibold">Kanban</h1>
        <p className="text-muted-foreground mt-0.5 text-sm">
          {project.name} · kéo thẻ bằng nút ⠿ để đổi trạng thái
          {rows.length === BOARD_LIMIT && ` · hiển thị ${BOARD_LIMIT} lead gần nhất`}
        </p>
      </div>
      <BoardClient
        leads={boardLeads}
        telesales={telesales}
        canRecall={user.role === "admin" || user.role === "ql"}
      />
    </div>
  );
}
