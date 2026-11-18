"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell, Menu, Phone, Search } from "lucide-react";
import { AccountMenu } from "@/components/account-menu";
import { navItemCount, type NavBadges } from "@/components/app-nav";
import {
  SidebarContent,
  type SidebarProject,
  type SidebarUser,
} from "@/components/app-sidebar";
import { CommandPalette } from "@/components/command-palette";
import { laVanPhong } from "@/lib/vai-tro";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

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

  // Điện thoại + iPad (<1280px) ở Hộp thư chế độ gọn: ẩn thanh này để khung chat cao hơn — bấm
  // "Tìm & lọc" trong Hộp thư là hiện lại (xem hop-thu/khung-gon.tsx). Điện thoại đang mở 1 cuộc Chat
  // Website (data-chat-web-gon) cũng ẩn — nút ← trong khung chat quay lại danh sách.
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center max-xl:[body:has([data-hop-thu-gon])_&]:hidden max-md:[body:has([data-chat-web-gon])_&]:hidden gap-3 border-b border-white/70 bg-background/72 px-3 shadow-[0_1px_0_oklch(1_0_0/0.86),0_16px_42px_-34px_oklch(0.2_0.04_252/0.45)] backdrop-blur-xl md:px-6">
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
            {/* dayDu: menu trượt rộng 288px — hiện đủ chữ, không dùng dải biểu tượng. */}
            <SidebarContent
              dayDu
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
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2"
          aria-label="Hương Chất Kids - CRM"
        >
          <span className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-xl shadow-[inset_0_1px_0_oklch(1_0_0/0.28),0_2px_8px_-1px_color-mix(in_oklab,var(--primary)_50%,transparent)] ring-1 ring-inset ring-white/10">
            <Phone className="size-3.5" aria-hidden />
          </span>
          <span className="font-heading hidden font-semibold tracking-tight sm:inline">
            Hương Chất Kids - CRM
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

      {/* Văn phòng (kế toán/kho/marketing) không tra khách — ẩn ô tìm (01/10/2026). */}
      {laVanPhong(user.role) ? <div className="flex-1" /> : (
      <form action="/search" method="GET" className="relative max-w-xl flex-1">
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
          aria-label="Tìm khách theo số điện thoại, tên khách hoặc tên sản phẩm"
          placeholder="Tìm SĐT, tên khách hoặc sản phẩm…"
          className="h-10 rounded-2xl border-white/75 bg-white/86 pl-9 pr-16 text-sm shadow-[inset_0_1px_0_rgba(255,255,255,.94),0_14px_36px_-30px_rgba(15,37,75,.45)] transition-colors focus-visible:bg-card pointer-coarse:h-11"
          autoComplete="off"
        />
        <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded-lg bg-slate-100 px-2 py-1 font-mono text-[10px] font-semibold text-slate-500 shadow-inner sm:block">
          Ctrl K
        </kbd>
      </form>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-2">
        {/* Bỏ nút đổi sáng/tối (app chưa có theme tối — nút vẽ bấm không ra gì).
            Chuông: dẫn tới Việc của tôi, chấm đỏ CHỈ hiện khi thật sự có lead cần gọi
            (trước đây chấm đỏ gắn cứng, người dùng tưởng luôn có thông báo mới). */}
        <Link
          href="/my"
          className="relative hidden size-9 items-center justify-center rounded-2xl border border-white/80 bg-white/80 text-slate-600 shadow-[0_10px_24px_-18px_rgba(15,37,75,.42)] transition-colors hover:text-primary sm:flex"
          aria-label={
            badges?.needCall
              ? `${badges.needCall} lead cần gọi — mở Việc của tôi`
              : "Việc của tôi"
          }
          title={
            badges?.needCall
              ? `${badges.needCall} lead cần gọi`
              : "Không có lead nào cần gọi"
          }
        >
          <Bell className="size-4" aria-hidden />
          {badges?.needCall ? (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
              {badges.needCall > 99 ? "99+" : badges.needCall}
            </span>
          ) : null}
        </Link>
        <AccountMenu displayName={user.displayName} role={user.role} chucDanh={user.chucDanh ?? null} anh={user.anh ?? null} />
      </div>
    </header>
  );
}
