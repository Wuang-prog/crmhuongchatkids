"use client";

import { useState } from "react";
import { Headset, Menu, Phone, Sparkles } from "lucide-react";
import { AppNav, navItemCount, type NavBadges } from "@/components/app-nav";
import { CommandPalette } from "@/components/command-palette";
import { UserAvatar } from "@/components/user-avatar";
import { ROLE_LABEL } from "@/lib/format";
import { ChucDanhBadge } from "@/components/chuc-danh-badge";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

export type SidebarUser = {
  displayName: string;
  role: string;
  /** Đội TLsale — ẩn Hộp thư page (28/09/2026, lib/pham-vi-don.ts `xemHopThu`). */
  anHopThu?: boolean;
  /** Được vào mục Zalo OA (lib/quyen-zalo-oa.ts). */
  xemZalo?: boolean;
  /** Chức danh NS / PS / LS tháng này (18/11/2026) — chỉ đội bán, null = không có. */
  chucDanh?: { ma: string; doanhThu: number } | null;
  /** Ảnh đại diện (18/11/2026, lib/anh-dai-dien-nv.ts) — null = chữ cái đầu. */
  anh?: string | null;
  /** Tab người này tự ẩn (24/11/2026, nút "Sửa menu" cuối thanh bên). */
  menuAn?: string[];
};
export type SidebarProject = { id: number; name: string };

export function SidebarContent({
  user,
  projects,
  selectedProjectId,
  badges,
  onNavigate,
  dayDu = false,
  onMoRong,
}: {
  user: SidebarUser;
  projects: SidebarProject[];
  selectedProjectId: number | null;
  badges?: NavBadges;
  onNavigate?: () => void;
  /** Luôn bản đầy đủ (menu trượt điện thoại) — xem `AppNav`. */
  /** Dải biểu tượng: bấm ☰ mở menu đầy đủ có tên (máy tính bảng, 25/09/2026). */
  onMoRong?: () => void;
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
            <p className="font-heading text-sidebar-foreground text-[1.05rem] leading-tight font-black tracking-tight">
              Hương Chất Kids - CRM
            </p>
            <p className="mt-1 text-[11px] leading-snug font-medium text-sidebar-foreground/72">
              Phần mềm quản lý khách hàng chuyên nghiệp
            </p>
          </div>
        </div>
      </div>

      {/* NÚT ☰ MỞ MENU ĐẦY ĐỦ — chỉ ở dải biểu tượng (máy tính bảng). Chủ 25/09/2026:
          "thanh tab bên trái giao diện iPad cần tối ưu ẩn hiện để tìm tab cho dễ" — 20
          biểu tượng không chữ thì không ai nhớ cái nào là gì. Bấm là trượt ra menu có
          tên (y bản điện thoại), chọn xong tự đóng; dải biểu tượng vẫn ở đó để bấm nhanh. */}
      {rail && onMoRong && (
        <div className="px-2 pb-2 xl:hidden">
          <button
            type="button"
            onClick={onMoRong}
            aria-label="Mở menu đầy đủ"
            title="Mở menu đầy đủ (có tên từng mục)"
            className="text-sidebar-foreground/85 hover:text-sidebar-accent-foreground mx-auto flex size-11 flex-col items-center justify-center rounded-2xl border border-white/12 bg-white/[0.07] transition-colors hover:bg-white/[0.12]"
          >
            <Menu className="size-5" aria-hidden />
            <span className="mt-0.5 text-[8.5px] leading-none font-semibold">Menu</span>
          </button>
        </div>
      )}

      {projects.length > 0 && (
        <div className={cn("px-4 pb-4", rail && "max-xl:px-2 max-xl:pb-3")}>
          {/* BẢNG LỆNH thay danh sách xổ: gõ tìm job hoặc nhảy thẳng màn hình.
              Đo trên bản dựng thử 100 job, danh sách xổ dài 2.800px và không có ô tìm
              — QL đa job đổi job hàng chục lần mỗi ngày thì không dùng nổi. */}
          <CommandPalette
            rail={rail}
            truocKhiMo={onNavigate}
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
            anHopThu={user.anHopThu}
            xemZalo={user.xemZalo}
            menuAn={user.menuAn}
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
                src="/brand/hc-crm-ai-telesale-160.webp"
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
          <UserAvatar name={user.displayName} src={user.anh} className="size-9 shrink-0" />
          <div className={cn("min-w-0 flex-1", rail && "max-xl:hidden")}>
            <p className="text-sidebar-foreground flex min-w-0 items-center gap-1.5 text-sm font-semibold">
              <span className="truncate">{user.displayName}</span>
              {user.chucDanh && <ChucDanhBadge ma={user.chucDanh.ma} doanhThu={user.chucDanh.doanhThu} />}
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
  const [moRong, setMoRong] = useState(false);
  // Role chỉ có 1 màn (sale) không cần side-rail — điều hướng gọn trên header.
  if (navItemCount(props.user.role) <= 1) return null;

  return (
    <>
      {/* 768–1279px: dải biểu tượng 72px; từ 1280px: thanh đầy đủ 256px như cũ. */}
      <aside className="hc-brand-surface border-sidebar-border sticky top-0 hidden h-dvh w-[4.5rem] shrink-0 border-r md:block xl:w-64">
        <SidebarContent {...props} onMoRong={() => setMoRong(true)} />
      </aside>
      {/* Menu đầy đủ trượt từ trái — chính bản điện thoại (dayDu), chọn xong tự đóng. */}
      <Sheet open={moRong} onOpenChange={setMoRong}>
        <SheetContent side="left" className="bg-sidebar w-72 p-0">
          <SheetTitle className="sr-only">Menu điều hướng</SheetTitle>
          <SidebarContent {...props} dayDu onNavigate={() => setMoRong(false)} />
        </SheetContent>
      </Sheet>
    </>
  );
}
