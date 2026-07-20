"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChartColumn,
  FileUp,
  HeartHandshake,
  Inbox,
  LayoutDashboard,
  PhoneCall,
  SquareKanban,
  TableProperties,
  Undo2,
  UsersRound,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; Icon: LucideIcon };

const NAV_BY_ROLE: Record<string, NavItem[]> = {
  admin: [
    { href: "/queue", label: "Hàng chờ chưa chia", Icon: Inbox },
    { href: "/board", label: "Kanban", Icon: SquareKanban },
    { href: "/leads", label: "Danh sách lead", Icon: TableProperties },
    { href: "/recall", label: "Thu hồi & chia lại", Icon: Undo2 },
    { href: "/resale", label: "Chăm sóc sau bán", Icon: HeartHandshake },
    { href: "/reports/monthly", label: "Báo cáo tháng", Icon: ChartColumn },
    { href: "/reports/overview", label: "Tổng quan job", Icon: LayoutDashboard },
    { href: "/users", label: "Người dùng", Icon: UsersRound },
    { href: "/projects", label: "Project & webhook", Icon: Webhook },
    { href: "/import", label: "Import CSV", Icon: FileUp },
  ],
  ql: [
    { href: "/queue", label: "Hàng chờ chưa chia", Icon: Inbox },
    { href: "/board", label: "Kanban", Icon: SquareKanban },
    { href: "/leads", label: "Danh sách lead", Icon: TableProperties },
    { href: "/recall", label: "Thu hồi & chia lại", Icon: Undo2 },
    { href: "/resale", label: "Chăm sóc sau bán", Icon: HeartHandshake },
    { href: "/reports/monthly", label: "Báo cáo tháng", Icon: ChartColumn },
    { href: "/reports/overview", label: "Tổng quan job", Icon: LayoutDashboard },
    { href: "/users", label: "Người dùng", Icon: UsersRound },
    { href: "/projects", label: "Project & webhook", Icon: Webhook },
  ],
  telesale: [{ href: "/my", label: "Lead của tôi", Icon: PhoneCall }],
  resale: [{ href: "/resale", label: "Chăm sóc sau bán", Icon: HeartHandshake }],
};

export function AppNav({
  role,
  onNavigate,
}: {
  role: string;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const items = NAV_BY_ROLE[role] ?? [];

  return (
    <nav className="flex flex-col gap-0.5">
      {items.map(({ href, label, Icon }) => {
        const active =
          pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-primary font-medium"
                : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
