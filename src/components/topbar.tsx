"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, Phone, Search } from "lucide-react";
import { AccountMenu } from "@/components/account-menu";
import { navItemCount, type NavBadges } from "@/components/app-nav";
import {
  SidebarContent,
  type SidebarProject,
  type SidebarUser,
} from "@/components/app-sidebar";
import { CommandPalette } from "@/components/command-palette";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export function Topbar({
  user,
  projects,
  selectedProjectId,
  badges,
}: {
  user: SidebarUser;
  projects: SidebarProject[];
  selectedProjectId: number | null;
  badges?: NavBadges;
}) {
  const [open, setOpen] = useState(false);
  // Role có rail (admin/ql) → hamburger mở nav trên mobile.
  // Role không rail (sale) → project switcher nằm ngay trên header mọi kích thước.
  const hasRail = navItemCount(user.role) > 1;

  return (
    <header className="bg-background/75 border-border sticky top-0 z-20 flex h-12 items-center gap-2 border-b px-2.5 backdrop-blur-xl md:px-4">
      {hasRail && (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 pointer-coarse:size-11 md:hidden"
              aria-label="Mở menu"
            >
              <Menu />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="bg-sidebar w-72 p-0">
            <SheetTitle className="sr-only">Menu điều hướng</SheetTitle>
            <SidebarContent
              user={user}
              projects={projects}
              selectedProjectId={selectedProjectId}
              badges={badges}
              onNavigate={() => setOpen(false)}
            />
          </SheetContent>
        </Sheet>
      )}

      {!hasRail && (
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="HC CRM">
          <span className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-xl shadow-[inset_0_1px_0_oklch(1_0_0/0.28),0_2px_8px_-1px_color-mix(in_oklab,var(--primary)_50%,transparent)] ring-1 ring-inset ring-white/10">
            <Phone className="size-3.5" aria-hidden />
          </span>
          <span className="font-heading hidden font-semibold tracking-tight sm:inline">
            HC CRM
          </span>
        </Link>
      )}

      {!hasRail && projects.length > 0 && (
        <div className="w-36 shrink-0 sm:w-44">
          <CommandPalette
            role={user.role}
            projects={projects}
            selectedProjectId={selectedProjectId}
          />
        </div>
      )}

      <form action="/search" method="GET" className="relative max-w-md flex-1">
        <Search
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
          aria-hidden
        />
        {/* aria-label BẮT BUỘC: ô này không có <label> nào (placeholder KHÔNG thay được
            nhãn — nó biến mất ngay khi gõ, và trình đọc màn hình không đọc). Ô nằm trên
            MỌI trang nên thiếu nhãn là lỗi lặp 27 lần. */}
        <Input
          type="search"
          name="q"
          aria-label="Tìm khách theo số điện thoại hoặc tên"
          placeholder="Tìm SĐT hoặc tên khách…"
          className="bg-muted/45 h-8 rounded-lg border-transparent pl-8 text-sm transition-colors focus-visible:bg-transparent pointer-coarse:h-11"
          autoComplete="off"
        />
      </form>

      <div className="ml-auto flex shrink-0 items-center gap-1">
        <AccountMenu displayName={user.displayName} role={user.role} />
      </div>
    </header>
  );
}
