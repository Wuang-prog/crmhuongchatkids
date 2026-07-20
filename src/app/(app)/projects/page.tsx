import { headers } from "next/headers";
import { requireUser } from "@/lib/auth";
import { getProjectsForUser, requireRolePage } from "@/lib/scope";
import { ProjectsClient } from "./projects-client";

export const metadata = { title: "Project & webhook · HC CRM" };

export default async function ProjectsPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const list = await getProjectsForUser(user);

  const headerStore = await headers();
  const host = headerStore.get("host") ?? "localhost:3000";
  const proto = host.startsWith("localhost") ? "http" : "https";
  const baseUrl = `${proto}://${host}`;

  return (
    <div className="mx-auto max-w-3xl">
      <ProjectsClient
        isAdmin={user.role === "admin"}
        baseUrl={baseUrl}
        projects={list.map((p) => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
          webhookSecret: p.webhookSecret,
        }))}
      />
    </div>
  );
}
