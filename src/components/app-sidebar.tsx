"use client";

import { Phone } from "lucide-react";
import { AppNav, navItemCount, type NavBadges } from "@/components/app-nav";
import { CommandPalette } from "@/components/command-palette";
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
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-2.5 pt-2.5 pb-2">
        <div className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-lg shadow-[inset_0_1px_0_oklch(1_0_0/0.28),0_2px_8px_-1px_color-mix(in_oklab,var(--primary)_45%,transparent)] ring-1 ring-inset ring-white/10">
          <Phone className="size-3.5" aria-hidden />
        </div>
        <div>
          <p className="font-heading text-sm leading-none font-semibold tracking-tight">
            HC CRM
          </p>
          <p className="text-muted-foreground mt-0.5 text-[10px] font-semibold tracking-[0.04em] uppercase">
            {ROLE_LABEL[user.role] ?? user.role}
          </p>
        </div>
      </div>

      {projects.length > 0 && (
        <div className="px-2.5 pb-2">
          {/* BẢNG LỆNH thay danh sách xổ: gõ tìm job hoặc nhảy thẳng màn hình.
              Đo trên bản dựng thử 100 job, danh sách xổ dài 2.800px và không có ô tìm
              — QL đa job đổi job hàng chục lần mỗi ngày thì không dùng nổi. */}
          <CommandPalette
            role={user.role}
            projects={projects}
            selectedProjectId={selectedProjectId}
          />
        </div>
      )}

      {/* Mờ dần ở đáy = dấu hiệu "còn mục bên dưới". Thanh 19-20 mục tràn khỏi laptop
          1366×768; trước đây cuộn được nhưng không có gì báo, nên người dùng tưởng hết. */}
      <div className="relative min-h-0 flex-1">
        <div className="h-full overflow-y-auto px-1.5 py-1">
          <AppNav role={user.role} badges={badges} onNavigate={onNavigate} />
        </div>
        <div
          className="from-sidebar pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t to-transparent"
          aria-hidden
        />
      </div>

      <div className="border-sidebar-border flex items-center gap-2 border-t p-2">
        <UserAvatar name={user.displayName} className="size-8" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{user.displayName}</p>
          <p className="text-muted-foreground text-[10px] font-semibold tracking-[0.04em] uppercase">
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
    <aside className="bg-sidebar border-sidebar-border sticky top-0 hidden h-dvh w-52 shrink-0 border-r md:block">
      <SidebarContent {...props} />
    </aside>
  );
}
