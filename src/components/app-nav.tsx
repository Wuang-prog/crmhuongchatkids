"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarClock,
  ChartColumn,
  FileUp,
  Filter,
  BadgeDollarSign,
  HandCoins,
  HeartHandshake,
  Inbox,
  LayoutDashboard,
  Lock,
  LayoutGrid,
  Link2,
  Megaphone,
  MessagesSquare,
  Package,
  PhoneCall,
  Repeat2,
  ShoppingCart,
  SquareKanban,
  Timer,
  Trophy,
  TableProperties,
  Undo2,
  UsersRound,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; Icon: LucideIcon };
type NavGroup = { title?: string; items: NavItem[] };

// Badge đếm ở sidebar — 2 con số KHÁC nhau, khác màu để không lẫn:
// needCall = lead CỦA TÔI cần gọi (primary); queue = hàng chờ CHƯA CHIA (amber).
export type NavBadges = { needCall: number; queue: number };

const NAV_BY_ROLE: Record<string, NavGroup[]> = {
  admin: [
    {
      items: [{ href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard }],
    },
    {
      title: "Vận hành",
      items: [
        { href: "/queue", label: "Hàng chờ chưa chia", Icon: Inbox },
        { href: "/board", label: "Kanban", Icon: SquareKanban },
        { href: "/leads", label: "Danh sách lead", Icon: TableProperties },
        { href: "/sales", label: "Bán hàng", Icon: ShoppingCart },
        { href: "/recall", label: "Thu hồi & chia lại", Icon: Undo2 },
        { href: "/resale", label: "Chăm sóc sau bán", Icon: HeartHandshake },
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
        { href: "/settings/channels", label: "Kênh chat", Icon: Link2 },
        { href: "/reconcile", label: "Đối soát COD", Icon: HandCoins },
      ],
    },
    {
      title: "Báo cáo",
      items: [
        { href: "/reports/monthly", label: "Báo cáo tháng", Icon: ChartColumn },
        { href: "/reports/funnel", label: "Phễu landing", Icon: Filter },
        { href: "/reports/speed", label: "Tốc độ gọi lead", Icon: Timer },
        { href: "/reports/calls", label: "Cuộc gọi", Icon: PhoneCall },
        { href: "/reports/overview", label: "Tổng quan job", Icon: LayoutGrid },
        { href: "/reports/resale", label: "Thưởng resale", Icon: Repeat2 },
        { href: "/reports/leaderboard", label: "Bảng xếp hạng", Icon: Trophy },
        { href: "/reports/nhan-su", label: "Doanh số nhân sự", Icon: BadgeDollarSign },
        { href: "/reports/data-thang", label: "Data theo tháng", Icon: CalendarClock },
        { href: "/reports/product", label: "Báo cáo sản phẩm", Icon: Package },
        { href: "/ads", label: "Quảng cáo", Icon: Megaphone },
      ],
    },
    {
      title: "Quản trị",
      items: [
        { href: "/users", label: "Người dùng", Icon: UsersRound },
        // Khách sỉ CHỈ có trong menu admin — ql/sale/resale không được biết mục này tồn
        // tại (trang vẫn tự chặn bằng requireAdmin, đây chỉ là lớp ngoài).
        { href: "/wholesale", label: "Khách sỉ", Icon: Lock },
        { href: "/projects", label: "Project & webhook", Icon: Webhook },
        { href: "/import", label: "Import CSV", Icon: FileUp },
      ],
    },
  ],
  ql: [
    {
      items: [{ href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard }],
    },
    {
      // QL vừa quản vừa gọi → việc gọi của mình đặt TRÊN nhóm điều phối
      title: "Việc của tôi",
      items: [{ href: "/my", label: "Lead của tôi", Icon: PhoneCall }],
    },
    {
      title: "Điều phối",
      items: [
        { href: "/queue", label: "Hàng chờ chưa chia", Icon: Inbox },
        { href: "/board", label: "Kanban", Icon: SquareKanban },
        { href: "/leads", label: "Danh sách lead", Icon: TableProperties },
        { href: "/sales", label: "Bán hàng", Icon: ShoppingCart },
        { href: "/recall", label: "Thu hồi & chia lại", Icon: Undo2 },
        { href: "/resale", label: "Chăm sóc sau bán", Icon: HeartHandshake },
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
        { href: "/settings/channels", label: "Kênh chat", Icon: Link2 },
        { href: "/reconcile", label: "Đối soát COD", Icon: HandCoins },
      ],
    },
    {
      title: "Báo cáo",
      items: [
        { href: "/reports/monthly", label: "Báo cáo tháng", Icon: ChartColumn },
        { href: "/reports/funnel", label: "Phễu landing", Icon: Filter },
        { href: "/reports/speed", label: "Tốc độ gọi lead", Icon: Timer },
        { href: "/reports/calls", label: "Cuộc gọi", Icon: PhoneCall },
        { href: "/reports/overview", label: "Tổng quan job", Icon: LayoutGrid },
        { href: "/reports/resale", label: "Thưởng resale", Icon: Repeat2 },
        { href: "/reports/leaderboard", label: "Bảng xếp hạng", Icon: Trophy },
        { href: "/reports/nhan-su", label: "Doanh số nhân sự", Icon: BadgeDollarSign },
        { href: "/reports/data-thang", label: "Data theo tháng", Icon: CalendarClock },
        { href: "/reports/product", label: "Báo cáo sản phẩm", Icon: Package },
        { href: "/ads", label: "Quảng cáo", Icon: Megaphone },
      ],
    },
    {
      title: "Quản trị",
      items: [
        { href: "/users", label: "Người dùng", Icon: UsersRound },
        { href: "/projects", label: "Project & webhook", Icon: Webhook },
      ],
    },
  ],
  sale: [
    {
      items: [
        { href: "/my", label: "Lead của tôi", Icon: PhoneCall },
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
      ],
    },
  ],
  resale: [
    {
      items: [
        { href: "/my", label: "Khách chăm sóc", Icon: HeartHandshake },
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
      ],
    },
  ],
};

/** Mọi mục điều hướng của 1 role, trải phẳng — dùng cho bảng lệnh Ctrl+K. */
export function navItemsForRole(
  role: string,
): { href: string; label: string; nhom: string }[] {
  return (NAV_BY_ROLE[role] ?? []).flatMap((g) =>
    g.items.map((i) => ({ href: i.href, label: i.label, nhom: g.title ?? "Chung" })),
  );
}

/** Tổng số mục nav của 1 role — dùng để quyết định có dựng side-rail hay không. */
export function navItemCount(role: string): number {
  return (NAV_BY_ROLE[role] ?? []).reduce((n, g) => n + g.items.length, 0);
}

export function AppNav({
  role,
  badges,
  onNavigate,
}: {
  role: string;
  badges?: NavBadges;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const groups = NAV_BY_ROLE[role] ?? [];

  // href → badge (số + màu). needCall & queue khác màu để QL không lẫn 2 con số.
  const badgeFor = (
    href: string,
  ): { n: number; cls: string } | null => {
    if (href === "/my" && badges?.needCall)
      return {
        n: badges.needCall,
        cls: "bg-primary/15 text-primary",
      };
    if (href === "/queue" && badges?.queue)
      return {
        n: badges.queue,
        cls: "bg-accent-warm/15 text-accent-warm",
      };
    return null;
  };

  return (
    <nav className="flex flex-col gap-1.5">
      {groups.map((group, gi) => (
        <div key={group.title ?? gi} className="flex flex-col gap-0.5">
          {group.title && (
            <p className="text-muted-foreground px-2.5 pt-1 pb-0.5 text-[10px] font-semibold tracking-[0.05em] uppercase">
              {group.title}
            </p>
          )}
          {group.items.map(({ href, label, Icon }) => {
            const active =
              pathname === href ||
              (href !== "/" && pathname.startsWith(href + "/"));
            const badge = badgeFor(href);
            return (
              <Link
                key={href}
                href={href}
                onClick={onNavigate}
                className={cn(
                  "relative flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors pointer-coarse:min-h-11",
                  active
                    ? "bg-primary/10 text-primary font-semibold before:absolute before:top-1/2 before:left-0 before:h-5 before:w-1 before:-translate-y-1/2 before:rounded-r-full before:bg-primary"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {badge && (
                  <span
                    className={cn(
                      "ml-auto inline-flex min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums",
                      badge.cls,
                    )}
                  >
                    {badge.n}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
