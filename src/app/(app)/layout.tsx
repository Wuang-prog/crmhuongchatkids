import { and, count, eq, inArray, isNotNull, lte, or } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { AppSidebar } from "@/components/app-sidebar";
import { Topbar } from "@/components/topbar";
import { PageTransition } from "@/components/page-transition";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import { getSelectedProject } from "@/lib/scope";
import { hideWholesaleCond } from "@/lib/wholesale";
import type { NavBadges } from "@/components/app-nav";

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

  // Badge sidebar (chỉ role có rail = admin/ql, cũng là role vừa quản vừa gọi):
  // needCall = lead của tôi cần gọi (mọi project mình); queue = hàng chờ project đang chọn.
  let badges: NavBadges | undefined;
  if (user.role === "admin" || user.role === "ql") {
    const memberIds =
      user.role === "admin"
        ? projects.map((p) => p.id)
        : await getMemberProjectIds(user.id);
    const nowTs = new Date(); // hẹn ĐÃ TỚI GIỜ — khớp tab "Cần gọi" ở /my, không lệch badge
    const [needCallR, queueR] = await Promise.all([
      memberIds.length > 0
        ? db
            .select({ n: count() })
            .from(leads)
            .where(
              and(
                eq(leads.assignedTo, user.id),
                inArray(leads.projectId, memberIds),
                hideWholesaleCond(user),
                or(
                  eq(leads.status, "moi"),
                  and(
                    eq(leads.status, "hen_lai"),
                    isNotNull(leads.henLaiAt),
                    lte(leads.henLaiAt, nowTs),
                  ),
                ),
              ),
            )
        : Promise.resolve([{ n: 0 }]),
      project
        ? db
            .select({ n: count() })
            .from(leads)
            .where(
              and(
                eq(leads.projectId, project.id),
                eq(leads.status, "cho_chia"),
                hideWholesaleCond(user),
              ),
            )
        : Promise.resolve([{ n: 0 }]),
    ]);
    badges = {
      needCall: Number(needCallR[0]?.n ?? 0),
      queue: Number(queueR[0]?.n ?? 0),
    };
  }

  // Khung CỐ ĐỊNH chiều cao màn (h-dvh, cửa sổ KHÔNG cuộn); chrome (sidebar/topbar) đứng
  // yên, chỉ VÙNG NỘI DUNG <main> tự cuộn trong khung — kiểu app SaaS (Linear/Notion).
  // Trang vừa màn = không thanh cuộn; trang dài (list/bảng) chỉ cuộn TRONG main, không
  // đẩy cả cửa sổ. Áp cho MỌI trang cùng lúc.
  return (
    <div className="hc-app-bg flex h-dvh overflow-hidden">
      <AppSidebar
        user={sidebarUser}
        projects={sidebarProjects}
        selectedProjectId={selectedProjectId}
        badges={badges}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar
          user={sidebarUser}
          projects={sidebarProjects}
          selectedProjectId={selectedProjectId}
          badges={badges}
        />
        <main className="flex-1 overflow-y-auto p-3 pb-20 md:p-6 md:pb-6">
          <PageTransition>{children}</PageTransition>
        </main>
      </div>
    </div>
  );
}
