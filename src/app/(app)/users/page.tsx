import { and, asc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { projectMembers, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectsForUser, requireRolePage } from "@/lib/scope";
import { UsersClient } from "./users-client";

export const metadata = { title: "Người dùng · HC CRM" };

export default async function UsersPage() {
  const actor = await requireUser();
  requireRolePage(actor, ["admin", "ql"]);
  const visibleProjects = await getProjectsForUser(actor);
  const projectIds = visibleProjects.map((p) => p.id);

  let list;
  if (actor.role === "admin") {
    list = await db.query.users.findMany({ orderBy: asc(users.id) });
  } else {
    // QL thấy user là member các project của mình (trừ admin)
    const memberRows =
      projectIds.length > 0
        ? await db
            .select({ userId: projectMembers.userId })
            .from(projectMembers)
            .where(inArray(projectMembers.projectId, projectIds))
        : [];
    const ids = [...new Set(memberRows.map((r) => r.userId)), actor.id];
    list = (
      await db.query.users.findMany({
        where: inArray(users.id, ids),
        orderBy: asc(users.id),
      })
    ).filter((u) => u.role !== "admin");
  }

  // Chỉ lấy membership TRONG các project actor được xem (admin = mọi project nên
  // vô hại; QL không rò project_id ngoài phạm vi quản lý).
  const memberships =
    list.length > 0 && projectIds.length > 0
      ? await db
          .select()
          .from(projectMembers)
          .where(
            and(
              inArray(
                projectMembers.userId,
                list.map((u) => u.id),
              ),
              inArray(projectMembers.projectId, projectIds),
            ),
          )
      : [];

  return (
    <div className="mx-auto max-w-4xl">
      <UsersClient
        actorId={actor.id}
        actorRole={actor.role}
        users={list.map((u) => ({
          id: u.id,
          username: u.username,
          displayName: u.displayName,
          role: u.role,
          active: u.active,
          projectIds: memberships
            .filter((m) => m.userId === u.id)
            .map((m) => m.projectId),
        }))}
        projects={visibleProjects.map((p) => ({ id: p.id, name: p.name }))}
      />
    </div>
  );
}
