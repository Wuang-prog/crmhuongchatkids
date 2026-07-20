import { AppSidebar } from "@/components/app-sidebar";
import { Topbar } from "@/components/topbar";
import { requireUser } from "@/lib/auth";
import { getSelectedProject } from "@/lib/scope";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const { projects, project } = await getSelectedProject(user);

  const sidebarUser = { displayName: user.displayName, role: user.role };
  const sidebarProjects = projects.map((p) => ({ id: p.id, name: p.name }));
  const selectedProjectId = project?.id ?? null;

  return (
    <div className="flex min-h-dvh">
      <AppSidebar
        user={sidebarUser}
        projects={sidebarProjects}
        selectedProjectId={selectedProjectId}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          user={sidebarUser}
          projects={sidebarProjects}
          selectedProjectId={selectedProjectId}
        />
        <main className="flex-1 p-3 pb-20 md:p-6 md:pb-6">{children}</main>
      </div>
    </div>
  );
}
