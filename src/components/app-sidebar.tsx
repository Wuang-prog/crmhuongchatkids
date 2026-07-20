"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Phone } from "lucide-react";
import { logout } from "@/app/login/actions";
import { selectProject } from "@/app/(app)/actions";
import { AppNav } from "@/components/app-nav";
import { ChangePasswordDialog } from "@/components/change-password-dialog";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  onNavigate,
}: {
  user: SidebarUser;
  projects: SidebarProject[];
  selectedProjectId: number | null;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-3 pt-4 pb-3">
        <div className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-md">
          <Phone className="size-4" aria-hidden />
        </div>
        <div>
          <p className="font-heading text-sm leading-none font-semibold">
            HC CRM
          </p>
          <p className="text-muted-foreground font-mono mt-0.5 text-[10px] tracking-[0.06em] uppercase">
            {ROLE_LABEL[user.role]}
          </p>
        </div>
      </div>

      {projects.length > 0 && (
        <div className="px-3 pb-3">
          <Select
            value={selectedProjectId ? String(selectedProjectId) : undefined}
            onValueChange={(v: string) =>
              startTransition(async () => {
                await selectProject(Number(v));
                router.refresh();
              })
            }
          >
            <SelectTrigger className="w-full" size="sm" aria-label="Chọn project">
              <SelectValue placeholder="Chọn project" />
            </SelectTrigger>
            <SelectContent>
              {projects.map((p) => (
                <SelectItem key={p.id} value={String(p.id)}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-2">
        <AppNav role={user.role} onNavigate={onNavigate} />
      </div>

      <div className="border-sidebar-border flex items-center gap-2 border-t p-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{user.displayName}</p>
        </div>
        <ChangePasswordDialog />
        <ThemeToggle />
        <form action={logout}>
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            className="size-9"
            aria-label="Đăng xuất"
          >
            <LogOut />
          </Button>
        </form>
      </div>
    </div>
  );
}

export function AppSidebar(props: {
  user: SidebarUser;
  projects: SidebarProject[];
  selectedProjectId: number | null;
}) {
  return (
    <aside className="bg-sidebar border-sidebar-border sticky top-0 hidden h-dvh w-60 shrink-0 border-r md:block">
      <SidebarContent {...props} />
    </aside>
  );
}
