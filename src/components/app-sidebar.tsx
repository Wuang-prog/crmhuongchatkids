"use client";

import { Phone } from "lucide-react";
import { AppNav, navItemCount, type NavBadges } from "@/components/app-nav";
import { ProjectSwitcher } from "@/components/project-switcher";
import { UserAvatar } from "@/components/user-avatar";
import { ROLE_LABEL } from "@/lib/format";

export type SidebarUser = {
  displayName: string;
  role: string;
};
export type SidebarProject = { id: number; name: string };

export function SidebarContent({
  user,
  projects,
  selectedProjectId,
  badges,
  onNavigate,
}: {
  user: SidebarUser;
  projects: SidebarProject[];
  selectedProjectId: number | null;
  badges?: NavBadges;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-white/[0.02] to-transparent">
      <div className="flex items-center gap-2.5 px-3 pt-3 pb-2">
        <div className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-xl shadow-[inset_0_1px_0_oklch(1_0_0/0.28),0_2px_8px_-1px_color-mix(in_oklab,var(--primary)_50%,transparent)] ring-1 ring-inset ring-white/10">
          <Phone className="size-4" aria-hidden />
        </div>
        <div>
          <p className="font-heading text-sm leading-none font-semibold tracking-tight">
            HC CRM
          </p>
          <p className="text-muted-foreground/80 mt-0.5 text-[10px] font-semibold tracking-[0.04em] uppercase">
            {ROLE_LABEL[user.role] ?? user.role}
          </p>
        </div>
      </div>

      {projects.length > 0 && (
        <div className="px-3 pb-2">
          <ProjectSwitcher
            projects={projects}
            selectedProjectId={selectedProjectId}
            className="w-full"
          />
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-2 py-1">
        <AppNav role={user.role} badges={badges} onNavigate={onNavigate} />
      </div>

      <div className="border-sidebar-border flex items-center gap-2.5 border-t p-2.5">
        <UserAvatar name={user.displayName} className="size-8" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{user.displayName}</p>
          <p className="text-muted-foreground/80 text-[10px] font-semibold tracking-[0.04em] uppercase">
            {ROLE_LABEL[user.role] ?? user.role}
          </p>
        </div>
      </div>
    </div>
  );
}

export function AppSidebar(props: {
  user: SidebarUser;
  projects: SidebarProject[];
  selectedProjectId: number | null;
  badges?: NavBadges;
}) {
  // Role chỉ có 1 màn (sale) không cần side-rail — điều hướng gọn trên header.
  if (navItemCount(props.user.role) <= 1) return null;

  return (
    <aside className="bg-sidebar border-sidebar-border sticky top-0 hidden h-dvh w-60 shrink-0 border-r md:block">
      <SidebarContent {...props} />
    </aside>
  );
}
