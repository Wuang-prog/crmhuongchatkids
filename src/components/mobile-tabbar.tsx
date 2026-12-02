"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BadgeDollarSign,
  HeartHandshake,
  IdCard,
  Inbox,
  ListChecks,
  MessagesSquare,
  PhoneCall,
  Search,
  TableProperties,
  Gauge,
  Truck,
  UsersRound,
  LayoutDashboard,
  ShoppingCart,
  HandCoins,
  Receipt,
  Package,
  Megaphone,
  Filter,
  type LucideIcon,
} from "lucide-react";
import type { NavBadges } from "@/components/app-nav";
import { cn } from "@/lib/utils";

type Tab = {
  href: string;
  label: string;
  Icon: LucideIcon;
  /** Con số nào bám vào tab này (nếu có). */
  badge?: keyof NavBadges;
};

/**
 * THANH TAB DƯỚI — chỉ mobile. Trước đây MỌI màn đều tốn 2 chạm (mở drawer hamburger →
 * chọn mục); 4 màn dùng suốt ngày nay còn 1 chạm, ngón cái với tới được vì nằm ở đáy.
 * Danh sách tab bám đúng quyền của từng role (sale không vào được /queue, /leads —
 * hiện tab dẫn tới trang 403 là bẫy).
 * 28/09/2026: thêm tab Hộp thư cho mọi role (chủ: "trả lại thanh tab dưới" — hộp thư giờ
 * là màn làm việc chính, phải 1 chạm là tới).
 */
const TABS_BY_ROLE: Record<string, Tab[]> = {
  admin: [
    { href: "/my", label: "Việc", Icon: PhoneCall, badge: "needCall" },
    { href: "/queue", label: "Hàng chờ", Icon: Inbox, badge: "queue" },
    { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
    { href: "/leads", label: "Lead", Icon: TableProperties },
    { href: "/search", label: "Tìm", Icon: Search },
  ],
  ql: [
    { href: "/my", label: "Việc", Icon: PhoneCall, badge: "needCall" },
    { href: "/queue", label: "Hàng chờ", Icon: Inbox, badge: "queue" },
    { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
    { href: "/leads", label: "Lead", Icon: TableProperties },
    { href: "/search", label: "Tìm", Icon: Search },
  ],
  // Telesale không vào hộp thư page (28/09/2026, lib/pham-vi-don.ts `xemHopThu`).
  sale: [
    { href: "/my", label: "Việc", Icon: PhoneCall, badge: "needCall" },
    { href: "/viec-hom-nay", label: "Hôm nay", Icon: ListChecks },
    { href: "/search", label: "Tìm", Icon: Search },
  ],
  // CSKH page (25/09/2026): làm việc ở hộp thư, không có hàng gọi. Ô Tìm chỉ ra khách
  // ĐÃ NHẮN PAGE (search/page.tsx) — cùng phạm vi quyền xem.
  cskh: [
    { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
    { href: "/khach-hang", label: "Khách", Icon: IdCard },
    { href: "/doanh-so-cua-toi", label: "Doanh số", Icon: BadgeDollarSign },
    { href: "/search", label: "Tìm", Icon: Search },
  ],
  sale_page: [
    { href: "/sale-page", label: "Dashboard", Icon: Gauge },
    { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
    { href: "/tinh-trang-don", label: "Đơn", Icon: Truck },
    { href: "/doanh-thu-team", label: "Team", Icon: UsersRound },
    { href: "/search", label: "Tìm", Icon: Search },
  ],
  // Văn phòng (01/10/2026): khớp lib/vai-tro.ts TRANG_VAN_PHONG.
  ke_toan: [
    { href: "/dashboard", label: "Tổng", Icon: LayoutDashboard },
    { href: "/sales", label: "Bán hàng", Icon: ShoppingCart },
    { href: "/reconcile", label: "COD", Icon: HandCoins },
    { href: "/chi-phi", label: "Chi phí", Icon: Receipt },
  ],
  kho: [{ href: "/kho", label: "Kho", Icon: Package }],
  marketing: [
    { href: "/ads", label: "Quảng cáo", Icon: Megaphone },
    { href: "/reports/funnel", label: "Phễu", Icon: Filter },
    { href: "/chi-phi", label: "Chi phí", Icon: Receipt },
    { href: "/reports/product", label: "Sản phẩm", Icon: Package },
  ],
  resale: [
    // 28/09/2026 — việc chăm sau giao hôm nay (D3/D7/D15/D30/D45/D60).
    { href: "/viec-hom-nay", label: "Hôm nay", Icon: ListChecks },
    { href: "/my", label: "Chăm sóc", Icon: HeartHandshake },
    { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
    { href: "/doanh-so-cua-toi", label: "Doanh số", Icon: BadgeDollarSign },
    { href: "/search", label: "Tìm", Icon: Search },
  ],
};

export function MobileTabbar({
  role,
  badges,
  anHopThu = false,
}: {
  role: string;
  badges?: NavBadges;
  /** Đội TLsale — bỏ tab Hộp thư (lib/pham-vi-don.ts `xemHopThu`). */
  anHopThu?: boolean;
}) {
  const pathname = usePathname();
  const tabs = (TABS_BY_ROLE[role] ?? []).filter((t) => !anHopThu || t.href !== "/hop-thu");
  if (tabs.length === 0) return null;

  return (
    <nav
      aria-label="Điều hướng nhanh"
      className="border-border/80 bg-card/96 fixed inset-x-0 bottom-0 z-30 grid border-t pb-[env(safe-area-inset-bottom)] [body:has([data-chat-mo])_&]:hidden shadow-[0_-16px_36px_-28px_oklch(0.23_0.02_252/0.45)] backdrop-blur-xl md:hidden"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map(({ href, label, Icon, badge }) => {
        const active =
          pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
        const n = badge ? (badges?.[badge] ?? 0) : 0;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex min-h-12 flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-medium transition-colors",
              active
                ? "text-primary font-bold"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span className="relative">
              <Icon className="size-[18px]" aria-hidden />
              {n > 0 && (
                <span className="bg-primary text-primary-foreground absolute -top-1.5 -right-2.5 inline-flex min-w-4 items-center justify-center rounded-full px-1 font-mono text-[9px] leading-4 font-semibold tabular-nums">
                  {n > 99 ? "99+" : n}
                </span>
              )}
            </span>
            <span className="max-w-full truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
