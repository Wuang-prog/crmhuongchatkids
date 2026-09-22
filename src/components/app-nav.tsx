"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BadgeDollarSign,
  CalendarClock,
  ChartColumn,
  FileUp,
  Filter,
  HandCoins,
  HeartHandshake,
  IdCard,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  Link2,
  Lock,
  Megaphone,
  MessagesSquare,
  Package,
  PhoneCall,
  Repeat2,
  ShoppingCart,
  SquareKanban,
  Timer,
  TableProperties,
  Trophy,
  Undo2,
  UsersRound,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; Icon: LucideIcon };
/** `thuGon`: nhóm gấp lại mặc định (bấm tiêu đề để mở) — cho các màn dùng thưa. */
type NavGroup = { title?: string; items: NavItem[]; thuGon?: boolean };

/**
 * 15/09/2026 — sếp: "sửa giao diện cho hợp lý, đừng phá". Bản rút gọn menu (Codex) làm
 * gọn thật, nhưng bỏ hẳn COD (chị Hương lọc đơn theo ngày xác nhận/nhận ở đây), Thu hồi,
 * Kênh chat (QL), Kanban và các báo cáo — trang vẫn có mà không đường nào tới. Giữ menu
 * chính gọn, đưa phần còn lại vào nhóm GẤP "Thêm" thay vì xoá lối vào.
 */
const VAN_HANH_THEM: NavItem[] = [
  { href: "/reconcile", label: "COD · đơn hàng", Icon: HandCoins },
  { href: "/recall", label: "Thu hồi", Icon: Undo2 },
  { href: "/board", label: "Kanban", Icon: SquareKanban },
];
const BAO_CAO_THEM: NavItem[] = [
  { href: "/reports/calls", label: "Cuộc gọi", Icon: PhoneCall },
  { href: "/reports/resale", label: "Resale", Icon: Repeat2 },
  { href: "/reports/leaderboard", label: "Xếp hạng", Icon: Trophy },
  { href: "/reports/nhan-su", label: "Nhân sự", Icon: BadgeDollarSign },
  { href: "/reports/data-thang", label: "Data tháng", Icon: CalendarClock },
  { href: "/reports/product", label: "Sản phẩm", Icon: Package },
  { href: "/reports/tin-nhan", label: "Phễu tin nhắn", Icon: MessagesSquare },
  { href: "/ads", label: "Quảng cáo", Icon: Megaphone },
];

// Badge đếm ở sidebar — 2 con số KHÁC nhau, khác màu để không lẫn:
// needCall = lead CỦA TÔI cần gọi (primary); queue = hàng chờ CHƯA CHIA (amber).
export type NavBadges = { needCall: number; queue: number };

const NAV_BY_ROLE: Record<string, NavGroup[]> = {
  admin: [
    {
      items: [
        { href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
      ],
    },
    {
      title: "Vận hành",
      items: [
        { href: "/queue", label: "Hàng chờ", Icon: Inbox },
        { href: "/leads", label: "Khách hàng", Icon: TableProperties },
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
        { href: "/sales", label: "Bán hàng", Icon: ShoppingCart },
        { href: "/resale", label: "Chăm sóc", Icon: HeartHandshake },
        // Hồ sơ 360 (chủ đưa mẫu 18/09/2026) — nhìn toàn cảnh một khách trước khi gọi.
        { href: "/khach-hang", label: "Thông tin khách hàng", Icon: IdCard },
      ],
    },
    {
      title: "Báo cáo",
      items: [
        { href: "/reports/overview", label: "Tổng quan", Icon: LayoutGrid },
        { href: "/reports/monthly", label: "Doanh số", Icon: ChartColumn },
        { href: "/reports/funnel", label: "Phễu", Icon: Filter },
        { href: "/reports/speed", label: "Tốc độ gọi", Icon: Timer },
      ],
    },
    {
      title: "Thêm",
      thuGon: true,
      items: [
        ...VAN_HANH_THEM,
        ...BAO_CAO_THEM,
        { href: "/wholesale", label: "Khách sỉ", Icon: Lock },
      ],
    },
    {
      title: "Quản trị",
      items: [
        { href: "/users", label: "Người dùng", Icon: UsersRound },
        { href: "/projects", label: "Project", Icon: Webhook },
        { href: "/import", label: "Import CSV", Icon: FileUp },
        { href: "/settings/channels", label: "Kênh chat", Icon: Link2 },
      ],
    },
  ],
  ql: [
    {
      items: [
        { href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
      ],
    },
    {
      // QL vừa quản vừa gọi → việc gọi của mình đặt TRÊN nhóm điều phối
      title: "Việc của tôi",
      items: [{ href: "/my", label: "Việc", Icon: PhoneCall }],
    },
    {
      title: "Điều phối",
      items: [
        { href: "/queue", label: "Hàng chờ", Icon: Inbox },
        { href: "/leads", label: "Khách hàng", Icon: TableProperties },
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
        { href: "/sales", label: "Bán hàng", Icon: ShoppingCart },
        { href: "/resale", label: "Chăm sóc", Icon: HeartHandshake },
        { href: "/khach-hang", label: "Thông tin khách hàng", Icon: IdCard },
      ],
    },
    {
      title: "Báo cáo",
      items: [
        { href: "/reports/overview", label: "Tổng quan", Icon: LayoutGrid },
        { href: "/reports/monthly", label: "Doanh số", Icon: ChartColumn },
        { href: "/reports/funnel", label: "Phễu", Icon: Filter },
        { href: "/reports/speed", label: "Tốc độ gọi", Icon: Timer },
      ],
    },
    {
      title: "Quản trị",
      items: [
        { href: "/users", label: "Người dùng", Icon: UsersRound },
        { href: "/projects", label: "Project", Icon: Webhook },
        { href: "/settings/channels", label: "Kênh chat", Icon: Link2 },
      ],
    },
    {
      title: "Thêm",
      thuGon: true,
      items: [...VAN_HANH_THEM, ...BAO_CAO_THEM],
    },
  ],
  sale: [
    {
      items: [
        { href: "/my", label: "Việc", Icon: PhoneCall },
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
      ],
    },
  ],
  /**
   * CSKH (21/09/2026 — chủ: "code thêm cơ chế cho tài khoản cskh"): ngoài việc chăm
   * khách và trực hộp thư, họ cần xem được DATA KHÁCH (hồ sơ 360, chỉ khách của mình)
   * và DOANH SỐ BẢN THÂN. Đơn họ lên bắn thẳng sang Nhanh, chỉ khác nguồn (CSKH).
   */
  resale: [
    {
      items: [
        { href: "/my", label: "Chăm sóc", Icon: HeartHandshake },
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
        { href: "/khach-hang", label: "Thông tin khách hàng", Icon: IdCard },
        { href: "/doanh-so-cua-toi", label: "Doanh số của tôi", Icon: BadgeDollarSign },
      ],
    },
  ],
};

/** Mọi mục điều hướng của 1 role, trải phẳng — dùng cho bảng lệnh Ctrl+K. */
export function navItemsForRole(
  role: string,
): { href: string; label: string; nhom: string }[] {
  return (NAV_BY_ROLE[role] ?? []).flatMap((g) =>
    g.items.map((i) => ({
      href: i.href,
      label: i.label,
      nhom: g.title ?? "Chung",
    })),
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
  const badgeFor = (href: string): { n: number; cls: string } | null => {
    if (href === "/my" && badges?.needCall)
      return {
        n: badges.needCall,
        cls: "bg-primary text-primary-foreground",
      };
    if (href === "/queue" && badges?.queue)
      return {
        n: badges.queue,
        cls: "bg-accent-warm text-accent-warm-foreground",
      };
    return null;
  };

  /**
   * DẢI BIỂU TƯỢNG (21/09/2026 — chủ: "tối ưu giao diện cho tất cả nền tảng").
   *
   * Dưới 1280px (máy tính bảng, cửa sổ hẹp) thanh bên co còn 72px: thanh 256px ăn hết
   * bề ngang mà màn hộp thư đang cần — đo trên iPad ngang 1194px, khung chat chỉ còn
   * ~190px cao và ~420px rộng, đúng 2 tin nhắn.
   *
   * Dựng HAI cây DOM, CSS chọn cây theo bề rộng, KHÔNG dùng JS đo màn hình: đo bằng JS
   * thì lần kết xuất đầu luôn ra cây sai rồi nháy sang cây đúng, mỗi lần mở trang.
   * Cây rail cố tình PHẲNG (bỏ nhóm, bỏ <details> thu gọn): ở 72px không còn chỗ cho
   * tiêu đề nhóm, mà <details> đóng thì các mục bên trong biến mất luôn.
   */
  const tatCaMuc = groups.flatMap((g) => g.items);

  return (
    <>
      <nav
        className="flex flex-col items-center gap-1 xl:hidden"
        aria-label="Điều hướng"
      >
        {tatCaMuc.map(({ href, label, Icon }) => {
          const active =
            pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
          const badge = badgeFor(href);
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              // title = mách nước khi di chuột; aria-label vì không có chữ nào hiện ra.
              title={label}
              aria-label={label}
              className={cn(
                "relative flex size-11 shrink-0 items-center justify-center rounded-2xl transition-all",
                active
                  ? "bg-[linear-gradient(135deg,var(--primary),color-mix(in_oklab,var(--primary),black_10%))] text-primary-foreground shadow-[0_16px_34px_-22px_color-mix(in_oklab,var(--primary)_92%,black)] ring-1 ring-white/18"
                  : "text-sidebar-foreground/78 hover:bg-white/[0.09] hover:text-sidebar-accent-foreground",
              )}
            >
              <Icon className="size-5 shrink-0" aria-hidden />
              {badge && (
                <span
                  className={cn(
                    "absolute -top-0.5 -right-0.5 inline-flex min-w-4 items-center justify-center rounded-full px-1 py-0.5 font-mono text-[9px] leading-none font-semibold tabular-nums ring-2 ring-sidebar",
                    badge.cls,
                  )}
                >
                  {badge.n > 99 ? "99+" : badge.n}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <nav className="hidden flex-col gap-1 xl:flex" aria-label="Điều hướng">
        {groups.map((group, gi) => {
        const dangTrong = group.items.some(
          ({ href }) => pathname === href || pathname.startsWith(href + "/"),
        );
        const Wrap: React.ElementType = group.thuGon ? "details" : "div";
        const wrapProps = group.thuGon ? { open: dangTrong || undefined } : {};
        return (
          <Wrap
            key={group.title ?? gi}
            className="flex flex-col gap-0.5"
            {...wrapProps}
          >
            {group.title &&
              (group.thuGon ? (
                <summary className="text-sidebar-foreground/46 hover:text-sidebar-foreground/80 flex cursor-pointer list-none items-center gap-1 px-3 pt-4 pb-1.5 text-[10px] font-bold tracking-[0.08em] uppercase select-none">
                  {group.title}
                  <span className="text-[9px] font-normal normal-case tracking-normal">
                    · {group.items.length} màn
                  </span>
                </summary>
              ) : (
                <p className="text-sidebar-foreground/46 px-3 pt-4 pb-1.5 text-[10px] font-bold tracking-[0.08em] uppercase">
                  {group.title}
                </p>
              ))}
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
                    "relative flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm transition-all pointer-coarse:min-h-11",
                    active
                      ? "bg-[linear-gradient(135deg,var(--primary),color-mix(in_oklab,var(--primary),black_10%))] text-primary-foreground font-bold shadow-[0_16px_34px_-22px_color-mix(in_oklab,var(--primary)_92%,black)] ring-1 ring-white/18"
                      : "text-sidebar-foreground/78 hover:bg-white/[0.09] hover:text-sidebar-accent-foreground",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-4.5 shrink-0",
                      active && "text-primary-foreground",
                    )}
                    aria-hidden
                  />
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
          </Wrap>
        );
      })}
      </nav>
    </>
  );
}
