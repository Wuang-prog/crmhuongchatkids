"use client";

import { useState } from "react";
import { Menu, Search } from "lucide-react";
import {
  SidebarContent,
  type SidebarProject,
  type SidebarUser,
} from "@/components/app-sidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export function Topbar({
  user,
  projects,
  selectedProjectId,
}: {
  user: SidebarUser;
  projects: SidebarProject[];
  selectedProjectId: number | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <header className="bg-background/80 border-border sticky top-0 z-20 flex h-14 items-center gap-2 border-b px-3 backdrop-blur md:px-6">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-9 md:hidden"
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
            onNavigate={() => setOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <form action="/search" method="GET" className="relative max-w-md flex-1">
        <Search
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
          aria-hidden
        />
        <Input
          type="search"
          name="q"
          placeholder="Tìm SĐT hoặc tên khách…"
          className="h-9 pl-8"
          autoComplete="off"
        />
      </form>
    </header>
  );
}
