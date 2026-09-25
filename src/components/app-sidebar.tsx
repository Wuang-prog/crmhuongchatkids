"use client";

import { Headset, Phone, Sparkles } from "lucide-react";
import { AppNav, navItemCount, type NavBadges } from "@/components/app-nav";
import { CommandPalette } from "@/components/command-palette";
import { UserAvatar } from "@/components/user-avatar";
import { ROLE_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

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
  dayDu = false,
}: {
  user: SidebarUser;
  projects: SidebarProject[];
  selectedProjectId: number | null;
  badges?: NavBadges;
  onNavigate?: () => void;
  /** Luôn bản đầy đủ (menu trượt điện thoại) — xem `AppNav`. */
  dayDu?: boolean;
}) {
  // Lớp `max-xl:` = DẢI BIỂU TƯỢNG 72px dưới 1280px (xem app-nav.tsx). Lớp gốc giữ
  // nguyên bản đầy đủ nên từ 1280px trở lên nhìn y như trước.
  const rail = !dayDu;
  return (
    <div className="flex h-full flex-col">
      <div className={cn("px-5 pt-5 pb-4", rail && "max-xl:px-2 max-xl:pt-4 max-xl:pb-3")}>
        <div className={cn("flex items-center gap-2.5", rail && "max-xl:justify-center")}>
          <div
            className={cn(
              "hc-sheen bg-primary text-primary-foreground flex size-12 shrink-0 items-center justify-center rounded-[1.05rem] shadow-[inset_0_1px_0_oklch(1_0_0/0.34),0_18px_40px_-24px_color-mix(in_oklab,var(--primary)_95%,black)] ring-1 ring-inset ring-white/25",
              rail && "max-xl:size-11",
            )}
          >
            <Phone className="size-6" aria-hidden />
          </div>
          <div className={cn("min-w-0", rail && "max-xl:hidden")}>
            <p className="font-heading text-sidebar-foreground text-2xl leading-none font-black tracking-tight">
              HC CRM
            </p>
            <p className="mt-1.5 text-xs font-semibold text-sidebar-foreground/72">
              Telesale · Khách hàng
            </p>
          </div>
        </div>
      </div>

      {projects.length > 0 && (
        <div className={cn("px-4 pb-4", rail && "max-xl:px-2 max-xl:pb-3")}>
          {/* BẢNG LỆNH thay danh sách xổ: gõ tìm job hoặc nhảy thẳng màn hình.
              Đo trên bản dựng thử 100 job, danh sách xổ dài 2.800px và không có ô tìm
              — QL đa job đổi job hàng chục lần mỗi ngày thì không dùng nổi. */}
          <CommandPalette
            rail={rail}
            role={user.role}
            projects={projects}
            selectedProjectId={selectedProjectId}
          />
        </div>
      )}

      {/* Mờ dần ở đáy = dấu hiệu "còn mục bên dưới". Thanh 19-20 mục tràn khỏi laptop
          1366×768; trước đây cuộn được nhưng không có gì báo, nên người dùng tưởng hết. */}
      <div className="relative min-h-0 flex-1">
        <div className={cn("h-full overflow-y-auto px-3 py-1", rail && "max-xl:px-2")}>
          <AppNav
            role={user.role}
            badges={badges}
            onNavigate={onNavigate}
            dayDu={dayDu}
          />
        </div>
        <div
          className="from-sidebar pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t to-transparent"
          aria-hidden
        />
      </div>

      <div className={cn("px-4 pb-4", rail && "max-xl:px-2 max-xl:pb-3")}>
        {/* Thẻ trang trí: chỉ hiện khi màn đủ cao. Laptop 768-900px thì nó chiếm ~90px làm
            menu phải cuộn sớm (Báo cáo/Quản trị bị đẩy khuất) — menu quan trọng hơn hình.
            Ở dải biểu tượng 72px thì không có chỗ. */}
        <div
          className={cn(
            "relative mb-3 hidden overflow-hidden rounded-2xl border border-white/12 bg-white/[0.07] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,.12)]",
            rail ? "xl:[@media(min-height:960px)]:block" : "[@media(min-height:960px)]:block",
          )}
        >
          <div className="flex items-center gap-3">
            <div className="hc-orbit flex size-14 shrink-0 items-center justify-center rounded-2xl bg-white/10">
              <img
                src="/brand/hc-crm-ai-telesale.webp"
                alt=""
                className="size-12 rounded-2xl object-cover object-[58%_18%]"
              />
            </div>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-bold text-white">
                Đội sales online
                <Sparkles className="size-3.5 text-cyan-200" aria-hidden />
              </p>
              <p className="mt-1 text-xs leading-snug text-white/62">
                Lead, inbox và đơn hàng đang chạy.
              </p>
            </div>
          </div>
        </div>
        <div
          className={cn(
            "flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.06] p-2.5",
            rail && "max-xl:justify-center max-xl:p-1.5",
          )}
          title={`${user.displayName} · ${ROLE_LABEL[user.role] ?? user.role}`}
        >
          <UserAvatar name={user.displayName} className="size-9 shrink-0" />
          <div className={cn("min-w-0 flex-1", rail && "max-xl:hidden")}>
            <p className="text-sidebar-foreground truncate text-sm font-semibold">
              {user.displayName}
            </p>
            <p className="text-sidebar-foreground/62 flex items-center gap-1 text-[10px] font-semibold tracking-[0.04em] uppercase">
              <Headset className="size-3" aria-hidden />
              {ROLE_LABEL[user.role] ?? user.role}
            </p>
          </div>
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
    // 768–1279px: dải biểu tượng 72px; từ 1280px: thanh đầy đủ 256px như cũ.
    <aside className="hc-brand-surface border-sidebar-border sticky top-0 hidden h-dvh w-[4.5rem] shrink-0 border-r md:block xl:w-64">
      <SidebarContent {...props} />
    </aside>
  );
}
