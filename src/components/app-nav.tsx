"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { luuMenuAn } from "@/app/(app)/account/actions";
import {
  BadgeDollarSign,
  BookOpenCheck,
  Bot,
  MessageSquareQuote,
  CalendarClock,
  ChartColumn,
  Contact,
  Ellipsis,
  FileUp,
  Filter,
  HandCoins,
  BookUser,
  HeartHandshake,
  IdCard,
  PackageSearch,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  ListChecks,
  Crown,
  Sparkles,
  MessageCircleWarning,
  Link2,
  Lock,
  Megaphone,
  MessagesSquare,
  Package,
  PhoneCall,
  Receipt,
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
  Gauge,
  Truck,
  Gem,
  Globe,
  NotebookPen,
  ClipboardList,
  UserSquare2,
  Gift,
  Store,
  Handshake,
  BarChart3,
  ArrowRightLeft,
  FilePlus2,
  Banknote,
  ShieldAlert,
  Wallet,
  Warehouse,
  MessageCircle,
  MessageCircleMore,
  GitCompareArrows,
  HeartPulse,
  Eye,
  PackageX,
  PackageCheck,
  EyeOff,
  Pencil,
  Check,
  RotateCcw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type NavItem = { href: string; label: string; Icon: LucideIcon };
const MUC_ZALO: NavItem = { href: "/zalo-oa", label: "Zalo OA", Icon: MessageCircle };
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
  { href: "/sale-page", label: "Dashboard Sale page", Icon: Gauge },
  { href: "/dashboard-cskh", label: "Dashboard CSKH", Icon: Gauge },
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
        // 28/09/2026 — chăm sóc sau giao D3/D7/D15/D30/D45/D60 theo từng đơn.
        { href: "/viec-hom-nay", label: "Việc cần làm hôm nay", Icon: ListChecks },
        // 29/11/2026 — khách hạng Bạc+ lâu chưa mua / chưa chăm / sắp lên hạng (lib/nhac-cham-hang.ts).
        // 01/12/2026 — bản tin SIMI: việc hôm nay + khách nên chăm để tăng doanh thu (lib/simi-goi-y.ts).
        { href: "/tang-doanh-thu", label: "Tăng doanh thu cùng SIMI", Icon: Sparkles },
        { href: "/bao-cao-simi", label: "Báo cáo SIMI", Icon: Bot },
        // 01/12/2026 — khách nhắn page đang chờ trả lời / chưa ai nhận (lib/khach-dang-cho.ts).
        { href: "/khach-dang-cho", label: "Khách đang chờ", Icon: MessageCircleWarning },
        // 04/12/2026 — khách đã chốt trong chat mà chưa lên đơn (lib/cho-len-don.ts).
        { href: "/cho-len-don", label: "Chốt chưa lên đơn", Icon: Timer },
        { href: "/bang-diem-tuan", label: "Bảng điểm tuần", Icon: Trophy },
        { href: "/khach-can-cham", label: "Khách hạng cần chăm", Icon: Crown },
        { href: "/nhat-ky", label: "Nhật ký làm việc", Icon: NotebookPen },
        { href: "/queue", label: "Hàng chờ", Icon: Inbox },
        // 15/10/2026 — mọi đơn huongchatkids.vn đổ về (lib/don-web.ts).
        { href: "/don-web", label: "Đơn website", Icon: Globe },
        { href: "/leads", label: "Khách hàng", Icon: TableProperties },
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
        // 28/10/2026 — chat trên huongchatkids.vn (lib/web-chat*.ts).
        { href: "/chat-web", label: "Chat Website", Icon: MessageCircleMore },
        // 06/10/2026 — tạo đơn cho khách MỚI chưa từng mua (kiểm SĐT trước, rồi mở form lên đơn).
        { href: "/tao-don", label: "Tạo đơn hàng", Icon: FilePlus2 },
        // 08/10/2026 — chiến dịch resale: nhắn / gọi khách cũ, đo khách mua lại.
        { href: "/chien-dich", label: "Chiến dịch Resale", Icon: Megaphone },
        // 10/10/2026 — hoàn tiền: Sale gửi → Kho → Kế toán → Admin chi trả.
        { href: "/hoan-tien", label: "Hoàn tiền", Icon: Banknote },
        // 19/10/2026 — Kho như Nhanh: tồn kho, xuất nhập kho, xuất bán (lib/kho.ts).
        { href: "/kho", label: "Kho", Icon: Warehouse },
        // 25/11/2026 — đơn tự vận chuyển chưa bấm Thành công trên Nhanh (lib/don-tu-van-chuyen.ts).
        { href: "/kho/tu-van-chuyen", label: "Đơn tự VC chưa bấm", Icon: PackageCheck },
        { href: "/sales", label: "Bán hàng", Icon: ShoppingCart },
        // 02/10/2026 — tình trạng TOÀN BỘ đơn (trạng thái Nhanh gửi về), lọc theo nhân viên.
        { href: "/tinh-trang-don", label: "Tình trạng đơn", Icon: Truck },
        { href: "/don-hoan-huy", label: "Đơn hoàn / huỷ", Icon: PackageX },
        { href: "/resale", label: "Chăm sóc", Icon: HeartHandshake },
        { href: "/khach-duoc-chia", label: "Khách được chia", Icon: BookUser },
        // 04/10/2026 — Thưởng: điểm (100 điểm = 100.000₫), nhiệm vụ; admin thưởng + phân tích.
        { href: "/thuong", label: "Thưởng", Icon: Gift },
        { href: "/phat", label: "Phạt", Icon: ShieldAlert },
        // 01/12/2026 — admin viết thông báo cho nhân viên (đẩy về máy + ghim đầu CRM).
        { href: "/gui-thong-bao", label: "Gửi thông báo", Icon: Megaphone },
        // Hồ sơ 360 (chủ đưa mẫu 18/09/2026) — nhìn toàn cảnh một khách trước khi gọi.
        { href: "/khach-hang", label: "Thông tin khách hàng", Icon: IdCard },
        // 30/10/2026 — tra khách đã mua một sản phẩm (cũng vào được từ ô tìm trên cùng).
        { href: "/khach-theo-san-pham", label: "Khách theo sản phẩm", Icon: PackageSearch },
      ],
    },
    {
      // NỘI BỘ — chỉ admin (22/09/2026, sếp: "tách bạch menu khách sỉ riêng"). Trước đây
      // Khách sỉ nằm lẫn trong nhóm gấp "Thêm", admin phải mở ra mới thấy. Đặt ngay dưới
      // Vận hành: để cuối menu thì laptop 768–900px bị thẻ tài khoản che, phải cuộn.
      title: "Nội bộ",
      items: [
        { href: "/wholesale", label: "Khách sỉ", Icon: Lock },
        // 02/11/2026 — bảng lương theo tháng (lib/luong.ts).
        { href: "/luong", label: "Bảng lương", Icon: Wallet },
      ],
    },
    {
      title: "Báo cáo",
      items: [
        { href: "/reports/overview", label: "Tổng quan", Icon: LayoutGrid },
        // 02/10/2026 — báo cáo cho chủ: doanh thu, chi phí, SP bán chạy/chậm, nhân viên + Excel.
        { href: "/bao-cao-tong-the", label: "Báo cáo tổng thể", Icon: ClipboardList },
        // 28/10/2026 — tháng này vs cùng kỳ tháng trước + đánh giá (lib/so-sanh-thang*.ts).
        { href: "/so-sanh-thang", label: "So sánh tháng", Icon: GitCompareArrows },
        // 17/11/2026 — mỗi sản phẩm × 12 tháng, đội bán + Shopee (lib/san-luong-thang.ts).
        { href: "/bao-cao-san-luong", label: "Sản lượng theo tháng", Icon: BarChart3 },
        { href: "/reports/monthly", label: "Doanh số", Icon: ChartColumn },
        // 05/10/2026 — doanh thu Shopee (đơn sàn kéo từ Nhanh), nguồn tách riêng.
        { href: "/doanh-thu-shopee", label: "Doanh thu Shopee", Icon: Store },
        // 10/11/2026 — đơn web qua link CTV, doanh thu tính lương (lib/doanh-thu-ctv.ts).
        { href: "/doanh-thu-ctv", label: "Doanh thu CTV", Icon: Handshake },
        // 16/11/2026 — đối chiếu đơn web gốc ↔ đơn Nhanh sau upsale, tách nguồn Web / Upsale (lib/upsale-web.ts).
        { href: "/upsale-web", label: "Upsale website", Icon: ArrowRightLeft },
        // 25/09/2026 — chủ: "tag riêng Sale" + "tab marketing-chi phí".
        { href: "/sale", label: "Sale & CSKH", Icon: Contact },
        // 02/10/2026 — hồ sơ từng nhân viên: doanh thu theo kỳ, hoạt động từng ngày, hiệu quả chăm.
        { href: "/ho-so-sale", label: "Hồ sơ Sale", Icon: UserSquare2 },
        // 01/10/2026 — team bán hàng (chia team, so sánh doanh số / SL sản phẩm).
        { href: "/doanh-thu-team", label: "Doanh thu team", Icon: UsersRound },
        { href: "/chi-phi", label: "Marketing · chi phí", Icon: Receipt },
        { href: "/reports/funnel", label: "Phễu", Icon: Filter },
        { href: "/reports/speed", label: "Tốc độ gọi", Icon: Timer },
        // 28/09/2026 — đọc hội thoại, phân tích cách trả lời, gợi ý trả lời (lib/ai).
        { href: "/ai-tro-ly", label: "Trợ lý AI", Icon: Bot },
        { href: "/kho-kien-thuc", label: "Kho kiến thức AI", Icon: BookOpenCheck },
        // 17/11/2026 — AI soạn kiến thức sức khoẻ trẻ em từ nguồn uy tín, admin duyệt, SIMI dùng (lib/ai/soan-suc-khoe.ts).
        { href: "/kien-thuc-suc-khoe", label: "Kiến thức sức khoẻ", Icon: HeartPulse },
        { href: "/kich-ban-sale", label: "Kịch bản sale AI", Icon: MessageSquareQuote },
        { href: "/agent-san-pham", label: "Agent sản phẩm", Icon: PackageSearch },
      ],
    },
    {
      title: "Thêm",
      thuGon: true,
      items: [...VAN_HANH_THEM, ...BAO_CAO_THEM],
    },
    {
      title: "Quản trị",
      items: [
        { href: "/users", label: "Người dùng", Icon: UsersRound },
        { href: "/projects", label: "Project", Icon: Webhook },
        { href: "/import", label: "Import CSV", Icon: FileUp },
        { href: "/settings/channels", label: "Kênh chat", Icon: Link2 },
        { href: "/settings/web", label: "Kết nối web", Icon: Globe },
        { href: "/settings/hang-thanh-vien", label: "Hạng thành viên", Icon: Gem },
      ],
    },
  ],
  // QL XEM FULL GIỐNG ADMIN (28/09/2026 — chủ: "chỉnh lại quyền TK quản lý có thể xem
  // full giống admin"): Dashboard, mọi báo cáo doanh thu, Bán hàng, Sale & CSKH, COD,
  // Quảng cáo, Trợ lý AI. Chỉ khác admin: không Khách sỉ, không Import CSV.
  ql: [
    {
      items: [{ href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard }],
    },
    {
      title: "Vận hành",
      items: [
        { href: "/my", label: "Việc", Icon: PhoneCall },
        { href: "/viec-hom-nay", label: "Việc cần làm hôm nay", Icon: ListChecks },
        // 29/11/2026 — khách hạng Bạc+ lâu chưa mua / chưa chăm / sắp lên hạng (lib/nhac-cham-hang.ts).
        // 01/12/2026 — bản tin SIMI: việc hôm nay + khách nên chăm để tăng doanh thu (lib/simi-goi-y.ts).
        { href: "/tang-doanh-thu", label: "Tăng doanh thu cùng SIMI", Icon: Sparkles },
        { href: "/bao-cao-simi", label: "Báo cáo SIMI", Icon: Bot },
        // 01/12/2026 — khách nhắn page đang chờ trả lời / chưa ai nhận (lib/khach-dang-cho.ts).
        { href: "/khach-dang-cho", label: "Khách đang chờ", Icon: MessageCircleWarning },
        // 04/12/2026 — khách đã chốt trong chat mà chưa lên đơn (lib/cho-len-don.ts).
        { href: "/cho-len-don", label: "Chốt chưa lên đơn", Icon: Timer },
        { href: "/bang-diem-tuan", label: "Bảng điểm tuần", Icon: Trophy },
        { href: "/khach-can-cham", label: "Khách hạng cần chăm", Icon: Crown },
        { href: "/nhat-ky", label: "Nhật ký làm việc", Icon: NotebookPen },
        { href: "/queue", label: "Hàng chờ", Icon: Inbox },
        // 15/10/2026 — mọi đơn huongchatkids.vn đổ về (lib/don-web.ts).
        { href: "/don-web", label: "Đơn website", Icon: Globe },
        { href: "/leads", label: "Khách hàng", Icon: TableProperties },
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
        // 28/10/2026 — chat trên huongchatkids.vn (lib/web-chat*.ts).
        { href: "/chat-web", label: "Chat Website", Icon: MessageCircleMore },
        // 06/10/2026 — tạo đơn cho khách MỚI chưa từng mua (kiểm SĐT trước, rồi mở form lên đơn).
        { href: "/tao-don", label: "Tạo đơn hàng", Icon: FilePlus2 },
        // 08/10/2026 — chiến dịch resale: nhắn / gọi khách cũ, đo khách mua lại.
        { href: "/chien-dich", label: "Chiến dịch Resale", Icon: Megaphone },
        // 10/10/2026 — hoàn tiền: Sale gửi → Kho → Kế toán → Admin chi trả.
        { href: "/hoan-tien", label: "Hoàn tiền", Icon: Banknote },
        // 19/10/2026 — Kho như Nhanh: tồn kho, xuất nhập kho, xuất bán (lib/kho.ts).
        { href: "/kho", label: "Kho", Icon: Warehouse },
        // 25/11/2026 — đơn tự vận chuyển chưa bấm Thành công trên Nhanh (lib/don-tu-van-chuyen.ts).
        { href: "/kho/tu-van-chuyen", label: "Đơn tự VC chưa bấm", Icon: PackageCheck },
        { href: "/sales", label: "Bán hàng", Icon: ShoppingCart },
        // 02/10/2026 — tình trạng TOÀN BỘ đơn (trạng thái Nhanh gửi về), lọc theo nhân viên.
        { href: "/tinh-trang-don", label: "Tình trạng đơn", Icon: Truck },
        { href: "/don-hoan-huy", label: "Đơn hoàn / huỷ", Icon: PackageX },
        { href: "/resale", label: "Chăm sóc", Icon: HeartHandshake },
        { href: "/khach-duoc-chia", label: "Khách được chia", Icon: BookUser },
        // 04/10/2026 — Thưởng: điểm (100 điểm = 100.000₫), nhiệm vụ; admin thưởng + phân tích.
        { href: "/thuong", label: "Thưởng", Icon: Gift },
        { href: "/phat", label: "Phạt", Icon: ShieldAlert },
        { href: "/khach-hang", label: "Thông tin khách hàng", Icon: IdCard },
        { href: "/khach-theo-san-pham", label: "Khách theo sản phẩm", Icon: PackageSearch },
      ],
    },
    {
      title: "Báo cáo",
      items: [
        { href: "/reports/overview", label: "Tổng quan", Icon: LayoutGrid },
        // 02/10/2026 — báo cáo cho chủ: doanh thu, chi phí, SP bán chạy/chậm, nhân viên + Excel.
        { href: "/bao-cao-tong-the", label: "Báo cáo tổng thể", Icon: ClipboardList },
        // 28/10/2026 — tháng này vs cùng kỳ tháng trước + đánh giá (lib/so-sanh-thang*.ts).
        { href: "/so-sanh-thang", label: "So sánh tháng", Icon: GitCompareArrows },
        // 17/11/2026 — mỗi sản phẩm × 12 tháng, đội bán + Shopee (lib/san-luong-thang.ts).
        { href: "/bao-cao-san-luong", label: "Sản lượng theo tháng", Icon: BarChart3 },
        { href: "/reports/monthly", label: "Doanh số", Icon: ChartColumn },
        // 05/10/2026 — doanh thu Shopee (đơn sàn kéo từ Nhanh), nguồn tách riêng.
        { href: "/doanh-thu-shopee", label: "Doanh thu Shopee", Icon: Store },
        // 10/11/2026 — đơn web qua link CTV, doanh thu tính lương (lib/doanh-thu-ctv.ts).
        { href: "/doanh-thu-ctv", label: "Doanh thu CTV", Icon: Handshake },
        // 16/11/2026 — đối chiếu đơn web gốc ↔ đơn Nhanh sau upsale, tách nguồn Web / Upsale (lib/upsale-web.ts).
        { href: "/upsale-web", label: "Upsale website", Icon: ArrowRightLeft },
        { href: "/sale", label: "Sale & CSKH", Icon: Contact },
        // 02/10/2026 — hồ sơ từng nhân viên: doanh thu theo kỳ, hoạt động từng ngày, hiệu quả chăm.
        { href: "/ho-so-sale", label: "Hồ sơ Sale", Icon: UserSquare2 },
        // 01/10/2026 — team bán hàng (chia team, so sánh doanh số / SL sản phẩm).
        { href: "/doanh-thu-team", label: "Doanh thu team", Icon: UsersRound },
        { href: "/chi-phi", label: "Marketing · chi phí", Icon: Receipt },
        { href: "/reports/funnel", label: "Phễu", Icon: Filter },
        { href: "/reports/speed", label: "Tốc độ gọi", Icon: Timer },
        { href: "/ai-tro-ly", label: "Trợ lý AI", Icon: Bot },
        { href: "/kho-kien-thuc", label: "Kho kiến thức AI", Icon: BookOpenCheck },
        { href: "/kich-ban-sale", label: "Kịch bản sale AI", Icon: MessageSquareQuote },
        { href: "/agent-san-pham", label: "Agent sản phẩm", Icon: PackageSearch },
      ],
    },
    {
      title: "Thêm",
      thuGon: true,
      items: [...VAN_HANH_THEM, ...BAO_CAO_THEM],
    },
    {
      title: "Quản trị",
      items: [
        { href: "/users", label: "Người dùng", Icon: UsersRound },
        { href: "/projects", label: "Project", Icon: Webhook },
        { href: "/settings/channels", label: "Kênh chat", Icon: Link2 },
      ],
    },
  ],
  sale: [
    {
      items: [
        { href: "/my", label: "Việc", Icon: PhoneCall },
        { href: "/viec-hom-nay", label: "Việc cần làm hôm nay", Icon: ListChecks },
        // 29/11/2026 — khách hạng Bạc+ lâu chưa mua / chưa chăm / sắp lên hạng (lib/nhac-cham-hang.ts).
        // 01/12/2026 — bản tin SIMI: việc hôm nay + khách nên chăm để tăng doanh thu (lib/simi-goi-y.ts).
        { href: "/tang-doanh-thu", label: "Tăng doanh thu cùng SIMI", Icon: Sparkles },
        { href: "/bao-cao-simi", label: "Báo cáo SIMI", Icon: Bot },
        { href: "/agent-san-pham", label: "Kịch bản sản phẩm", Icon: PackageSearch },
        { href: "/khach-can-cham", label: "Khách hạng cần chăm", Icon: Crown },
        { href: "/nhat-ky", label: "Nhật ký làm việc", Icon: NotebookPen },
        // 06/10/2026 — tạo đơn cho khách MỚI chưa từng mua (kiểm SĐT trước, rồi mở form lên đơn).
        { href: "/tao-don", label: "Tạo đơn hàng", Icon: FilePlus2 },
        // 08/10/2026 — chiến dịch resale: nhắn / gọi khách cũ, đo khách mua lại.
        { href: "/chien-dich", label: "Chiến dịch Resale", Icon: Megaphone },
        // 10/10/2026 — hoàn tiền: Sale gửi → Kho → Kế toán → Admin chi trả.
        { href: "/hoan-tien", label: "Hoàn tiền", Icon: Banknote },
        { href: "/don-hoan-huy", label: "Đơn hoàn / huỷ", Icon: PackageX },
        // 28/09/2026: Telesale không vào hộp thư page (lib/pham-vi-don.ts `xemHopThu`).
        // 01/10/2026: tra cứu mọi khách trong job (chỉ đọc — lib/scope.ts traCuuDuocKhach).
        // 01/12/2026 — mặc định mở "Khách của tôi" (lib/khach-cua-toi.ts), chip "Tất cả khách" để tra cứu.
        { href: "/khach-hang", label: "Khách của tôi", Icon: IdCard },
        { href: "/khach-theo-san-pham", label: "Khách theo sản phẩm", Icon: PackageSearch },
        { href: "/thuong", label: "Thưởng", Icon: Gift },
        { href: "/phat", label: "Phạt", Icon: ShieldAlert },
      ],
    },
  ],
  /**
   * CSKH (21/09/2026 — chủ: "code thêm cơ chế cho tài khoản cskh"): ngoài việc chăm
   * khách và trực hộp thư, họ cần xem được DATA KHÁCH (hồ sơ 360, chỉ khách của mình)
   * và DOANH SỐ BẢN THÂN. Đơn họ lên bắn thẳng sang Nhanh, chỉ khác nguồn (CSKH).
   */
  /**
   * CSKH PAGE (25/09/2026 — chủ: "crm chỉ đang phục vụ telesale và resale, cskh page thì
   * chưa dùng được"). Đội trực page chat: làm việc ở HỘP THƯ (trả lời, tin nhanh, gắn
   * thẻ, lên đơn — đơn tự đi nguồn Nhanh CSKH), xem hồ sơ khách đã nhắn page, và doanh
   * số của mình. Không có hàng gọi / chia lead / báo cáo.
   */
  cskh: [
    {
      items: [
        { href: "/dashboard-cskh", label: "Dashboard", Icon: Gauge },
        // 29/11/2026 — số QL/admin chia từ hàng chờ (assigned_to) nằm ở màn Việc.
        { href: "/my", label: "Việc", Icon: PhoneCall },
        { href: "/khach-duoc-chia", label: "Khách được chia", Icon: BookUser },
        // 05/10/2026 — job chăm chung (HC COS): CSKH làm việc D3…D60 + D0.
        { href: "/viec-hom-nay", label: "Việc cần làm hôm nay", Icon: ListChecks },
        // 29/11/2026 — khách hạng Bạc+ lâu chưa mua / chưa chăm / sắp lên hạng (lib/nhac-cham-hang.ts).
        // 01/12/2026 — bản tin SIMI: việc hôm nay + khách nên chăm để tăng doanh thu (lib/simi-goi-y.ts).
        { href: "/tang-doanh-thu", label: "Tăng doanh thu cùng SIMI", Icon: Sparkles },
        { href: "/bao-cao-simi", label: "Báo cáo SIMI", Icon: Bot },
        { href: "/agent-san-pham", label: "Kịch bản sản phẩm", Icon: PackageSearch },
        // 01/12/2026 — khách nhắn page đang chờ trả lời / chưa ai nhận (lib/khach-dang-cho.ts).
        { href: "/khach-dang-cho", label: "Khách đang chờ", Icon: MessageCircleWarning },
        // 04/12/2026 — khách đã chốt trong chat mà chưa lên đơn (lib/cho-len-don.ts).
        { href: "/cho-len-don", label: "Chốt chưa lên đơn", Icon: Timer },
        { href: "/bang-diem-tuan", label: "Bảng điểm tuần", Icon: Trophy },
        { href: "/khach-can-cham", label: "Khách hạng cần chăm", Icon: Crown },
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
        // 28/10/2026 — chat trên huongchatkids.vn (lib/web-chat*.ts).
        { href: "/chat-web", label: "Chat Website", Icon: MessageCircleMore },
        // 06/10/2026 — tạo đơn cho khách MỚI chưa từng mua (kiểm SĐT trước, rồi mở form lên đơn).
        { href: "/tao-don", label: "Tạo đơn hàng", Icon: FilePlus2 },
        // 08/10/2026 — chiến dịch resale: nhắn / gọi khách cũ, đo khách mua lại.
        { href: "/chien-dich", label: "Chiến dịch Resale", Icon: Megaphone },
        // 10/10/2026 — hoàn tiền: Sale gửi → Kho → Kế toán → Admin chi trả.
        { href: "/hoan-tien", label: "Hoàn tiền", Icon: Banknote },
        { href: "/tinh-trang-don", label: "Tình trạng đơn", Icon: Truck },
        { href: "/don-hoan-huy", label: "Đơn hoàn / huỷ", Icon: PackageX },
        // 01/12/2026 — mặc định mở "Khách của tôi" (lib/khach-cua-toi.ts), chip "Tất cả khách" để tra cứu.
        { href: "/khach-hang", label: "Khách của tôi", Icon: IdCard },
        { href: "/khach-theo-san-pham", label: "Khách theo sản phẩm", Icon: PackageSearch },
        {
          href: "/doanh-so-cua-toi",
          label: "Doanh số của tôi",
          Icon: BadgeDollarSign,
        },
        { href: "/thuong", label: "Thưởng", Icon: Gift },
        { href: "/phat", label: "Phạt", Icon: ShieldAlert },
      ],
    },
  ],
  // SALE PAGE (01/10/2026 — tách khỏi CSKH page): cùng màn làm việc, chỉ khác nguồn đơn.
  // 01/10/2026 — thêm Dashboard (doanh thu / mục tiêu / hiệu suất / sản phẩm), Tình trạng
  // đơn (trạng thái Nhanh gửi về), Doanh thu team.
  sale_page: [
    {
      items: [
        { href: "/sale-page", label: "Dashboard", Icon: Gauge },
        // 01/12/2026 — bản tin SIMI: việc hôm nay + khách nên chăm để tăng doanh thu (lib/simi-goi-y.ts).
        { href: "/tang-doanh-thu", label: "Tăng doanh thu cùng SIMI", Icon: Sparkles },
        { href: "/bao-cao-simi", label: "Báo cáo SIMI", Icon: Bot },
        { href: "/agent-san-pham", label: "Kịch bản sản phẩm", Icon: PackageSearch },
        // 01/12/2026 — khách nhắn page đang chờ trả lời / chưa ai nhận (lib/khach-dang-cho.ts).
        { href: "/khach-dang-cho", label: "Khách đang chờ", Icon: MessageCircleWarning },
        // 04/12/2026 — khách đã chốt trong chat mà chưa lên đơn (lib/cho-len-don.ts).
        { href: "/cho-len-don", label: "Chốt chưa lên đơn", Icon: Timer },
        { href: "/bang-diem-tuan", label: "Bảng điểm tuần", Icon: Trophy },
        { href: "/khach-can-cham", label: "Khách hạng cần chăm", Icon: Crown },
        // 29/11/2026 — số QL/admin chia từ hàng chờ (assigned_to) nằm ở màn Việc.
        { href: "/my", label: "Việc", Icon: PhoneCall },
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
        // 28/10/2026 — chat trên huongchatkids.vn (lib/web-chat*.ts).
        { href: "/chat-web", label: "Chat Website", Icon: MessageCircleMore },
        // 06/10/2026 — tạo đơn cho khách MỚI chưa từng mua (kiểm SĐT trước, rồi mở form lên đơn).
        { href: "/tao-don", label: "Tạo đơn hàng", Icon: FilePlus2 },
        // 08/10/2026 — chiến dịch resale: nhắn / gọi khách cũ, đo khách mua lại.
        { href: "/chien-dich", label: "Chiến dịch Resale", Icon: Megaphone },
        // 10/10/2026 — hoàn tiền: Sale gửi → Kho → Kế toán → Admin chi trả.
        { href: "/hoan-tien", label: "Hoàn tiền", Icon: Banknote },
        { href: "/tinh-trang-don", label: "Tình trạng đơn", Icon: Truck },
        { href: "/don-hoan-huy", label: "Đơn hoàn / huỷ", Icon: PackageX },
        { href: "/doanh-thu-team", label: "Doanh thu team", Icon: UsersRound },
        // 01/12/2026 — mặc định mở "Khách của tôi" (lib/khach-cua-toi.ts), chip "Tất cả khách" để tra cứu.
        { href: "/khach-hang", label: "Khách của tôi", Icon: IdCard },
        { href: "/khach-theo-san-pham", label: "Khách theo sản phẩm", Icon: PackageSearch },
        { href: "/thuong", label: "Thưởng", Icon: Gift },
        { href: "/phat", label: "Phạt", Icon: ShieldAlert },
      ],
    },
  ],
  // VĂN PHÒNG — CHỈ XEM (01/10/2026). Danh sách trang = lib/vai-tro.ts TRANG_VAN_PHONG
  // (máy chủ chặn theo danh sách đó; menu chỉ để khớp).
  ke_toan: [
    {
      items: [
        { href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
        { href: "/bao-cao-tong-the", label: "Báo cáo tổng thể", Icon: ClipboardList },
        { href: "/reports/monthly", label: "Doanh số", Icon: ChartColumn },
        // 17/11/2026 — mỗi sản phẩm × 12 tháng, đội bán + Shopee (lib/san-luong-thang.ts).
        { href: "/bao-cao-san-luong", label: "Sản lượng theo tháng", Icon: BarChart3 },
        // 05/10/2026 — doanh thu Shopee (đơn sàn kéo từ Nhanh), nguồn tách riêng.
        { href: "/doanh-thu-shopee", label: "Doanh thu Shopee", Icon: Store },
        // 10/11/2026 — đơn web qua link CTV, doanh thu tính lương (lib/doanh-thu-ctv.ts).
        { href: "/doanh-thu-ctv", label: "Doanh thu CTV", Icon: Handshake },
        // 16/11/2026 — đối chiếu đơn web gốc ↔ đơn Nhanh sau upsale, tách nguồn Web / Upsale (lib/upsale-web.ts).
        { href: "/upsale-web", label: "Upsale website", Icon: ArrowRightLeft },
        { href: "/sales", label: "Bán hàng", Icon: ShoppingCart },
        { href: "/reconcile", label: "COD · đơn hàng", Icon: HandCoins },
        // 10/10/2026 — hoàn tiền: Sale gửi → Kho → Kế toán → Admin chi trả.
        { href: "/hoan-tien", label: "Hoàn tiền", Icon: Banknote },
        { href: "/don-hoan-huy", label: "Đơn hoàn / huỷ", Icon: PackageX },
        { href: "/chi-phi", label: "Marketing · chi phí", Icon: Receipt },
        { href: "/thuong", label: "Thưởng", Icon: Gift },
        { href: "/luong", label: "Bảng lương", Icon: Wallet },
      ],
    },
  ],
  kho: [
    {
      items: [
        { href: "/kho", label: "Kho", Icon: Warehouse },
        // 25/11/2026 — đơn tự vận chuyển chưa bấm Thành công trên Nhanh (lib/don-tu-van-chuyen.ts).
        { href: "/kho/tu-van-chuyen", label: "Đơn tự VC chưa bấm", Icon: PackageCheck },
        // 10/10/2026 — hoàn tiền: Sale gửi → Kho → Kế toán → Admin chi trả.
        { href: "/hoan-tien", label: "Hoàn tiền", Icon: Banknote },
        { href: "/don-hoan-huy", label: "Đơn hoàn / huỷ", Icon: PackageX },
        // 17/11/2026 — mỗi sản phẩm × 12 tháng, đội bán + Shopee (lib/san-luong-thang.ts).
        { href: "/bao-cao-san-luong", label: "Sản lượng theo tháng", Icon: BarChart3 },
        { href: "/thuong", label: "Thưởng", Icon: Gift },
      ],
    },
  ],
  marketing: [
    {
      items: [
        { href: "/ads", label: "Quảng cáo", Icon: Megaphone },
        { href: "/chi-phi", label: "Marketing · chi phí", Icon: Receipt },
        { href: "/don-hoan-huy", label: "Đơn hoàn / huỷ", Icon: PackageX },
        // 02/10/2026 — hộp thư đầy đủ như CSKH page (chủ chọn).
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
        { href: "/khach-hang", label: "Thông tin khách hàng", Icon: IdCard },
        { href: "/reports/overview", label: "Tổng quan", Icon: LayoutGrid },
        { href: "/reports/funnel", label: "Phễu", Icon: Filter },
        { href: "/reports/tin-nhan", label: "Phễu tin nhắn", Icon: MessagesSquare },
        { href: "/reports/product", label: "Sản phẩm", Icon: Package },
        { href: "/thuong", label: "Thưởng", Icon: Gift },
      ],
    },
  ],
  resale: [
    {
      items: [
        // 02/10/2026 — Dashboard CSKH (doanh thu, data nhận / đã chăm / chưa chăm, SP bán tốt).
        { href: "/dashboard-cskh", label: "Dashboard", Icon: Gauge },
        { href: "/viec-hom-nay", label: "Việc cần làm hôm nay", Icon: ListChecks },
        // 29/11/2026 — khách hạng Bạc+ lâu chưa mua / chưa chăm / sắp lên hạng (lib/nhac-cham-hang.ts).
        // 01/12/2026 — bản tin SIMI: việc hôm nay + khách nên chăm để tăng doanh thu (lib/simi-goi-y.ts).
        { href: "/tang-doanh-thu", label: "Tăng doanh thu cùng SIMI", Icon: Sparkles },
        { href: "/bao-cao-simi", label: "Báo cáo SIMI", Icon: Bot },
        { href: "/agent-san-pham", label: "Kịch bản sản phẩm", Icon: PackageSearch },
        // 01/12/2026 — khách nhắn page đang chờ trả lời / chưa ai nhận (lib/khach-dang-cho.ts).
        { href: "/khach-dang-cho", label: "Khách đang chờ", Icon: MessageCircleWarning },
        // 04/12/2026 — khách đã chốt trong chat mà chưa lên đơn (lib/cho-len-don.ts).
        { href: "/cho-len-don", label: "Chốt chưa lên đơn", Icon: Timer },
        { href: "/bang-diem-tuan", label: "Bảng điểm tuần", Icon: Trophy },
        { href: "/khach-can-cham", label: "Khách hạng cần chăm", Icon: Crown },
        { href: "/tinh-trang-don", label: "Tình trạng đơn", Icon: Truck },
        { href: "/don-hoan-huy", label: "Đơn hoàn / huỷ", Icon: PackageX },
        { href: "/nhat-ky", label: "Nhật ký làm việc", Icon: NotebookPen },
        { href: "/my", label: "Chăm sóc", Icon: HeartHandshake },
        { href: "/khach-duoc-chia", label: "Khách được chia", Icon: BookUser },
        { href: "/hop-thu", label: "Hộp thư", Icon: MessagesSquare },
        // 06/10/2026 — tạo đơn cho khách MỚI chưa từng mua (kiểm SĐT trước, rồi mở form lên đơn).
        { href: "/tao-don", label: "Tạo đơn hàng", Icon: FilePlus2 },
        // 08/10/2026 — chiến dịch resale: nhắn / gọi khách cũ, đo khách mua lại.
        { href: "/chien-dich", label: "Chiến dịch Resale", Icon: Megaphone },
        // 10/10/2026 — hoàn tiền: Sale gửi → Kho → Kế toán → Admin chi trả.
        { href: "/hoan-tien", label: "Hoàn tiền", Icon: Banknote },

        // 01/12/2026 — mặc định mở "Khách của tôi" (lib/khach-cua-toi.ts), chip "Tất cả khách" để tra cứu.
        { href: "/khach-hang", label: "Khách của tôi", Icon: IdCard },
        { href: "/khach-theo-san-pham", label: "Khách theo sản phẩm", Icon: PackageSearch },
        {
          href: "/doanh-so-cua-toi",
          label: "Doanh số của tôi",
          Icon: BadgeDollarSign,
        },
        { href: "/thuong", label: "Thưởng", Icon: Gift },
        { href: "/phat", label: "Phạt", Icon: ShieldAlert },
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
  anHopThu = false,
  xemZalo = false,
  menuAn,
  badges,
  onNavigate,
  dayDu = false,
}: {
  role: string;
  /** Đội TLsale (Telesale + resale) không vào hộp thư page — bỏ mục Hộp thư. */
  anHopThu?: boolean;
  /** Được vào mục Zalo OA (02/12/2026, lib/quyen-zalo-oa.ts) — thêm tab ngay sau Hộp thư. */
  xemZalo?: boolean;
  /** Tab người này tự ẩn (24/11/2026) — chỉ giao diện, trang vẫn vào được bằng link / Ctrl+K. */
  menuAn?: string[];
  badges?: NavBadges;
  onNavigate?: () => void;
  /**
   * Luôn hiện bản ĐẦY ĐỦ (có chữ) bất kể bề rộng màn — cho menu trượt trên điện thoại.
   * Không có cờ này thì menu điện thoại (<768px) rơi vào dải biểu tượng và chỉ còn icon.
   */
  dayDu?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  // SỬA MENU (24/11/2026 — chủ: "chức năng edit có thể thêm hoặc ẩn các tab"): mỗi người tự ẩn / hiện lại tab.
  const [an, setAn] = useState<Set<string>>(() => new Set(menuAn ?? []));
  const [sua, setSua] = useState(false);
  const [dangLuu, batDauLuu] = useTransition();
  const nhomGoc = NAV_BY_ROLE[role] ?? [];
  const coHopThu = nhomGoc.some((g) => g.items.some((i) => i.href === "/hop-thu"));
  const nhomDu = nhomGoc
    .map((g, gi) => {
      // Tab Zalo OA: ngay sau Hộp thư; vai trò không có Hộp thư thì cuối nhóm đầu.
      const coZalo = xemZalo && (coHopThu ? g.items.some((i) => i.href === "/hop-thu") : gi === 0);
      const items = coZalo
        ? coHopThu
          ? g.items.flatMap((i) => (i.href === "/hop-thu" ? [i, MUC_ZALO] : [i]))
          : [...g.items, MUC_ZALO]
        : g.items;
      return { ...g, items: anHopThu ? items.filter((i) => i.href !== "/hop-thu") : items };
    })
    .filter((g) => g.items.length > 0);
  // Đang sửa: bày ĐỦ tab (tab ẩn mờ đi, bấm để hiện lại). Bình thường: bỏ tab đã ẩn.
  const groups = sua
    ? nhomDu
    : nhomDu
        .map((g) => ({ ...g, items: g.items.filter((i) => !an.has(i.href)) }))
        .filter((g) => g.items.length > 0);
  const tongMuc = nhomDu.reduce((n, g) => n + g.items.length, 0);
  const soAn = nhomDu.reduce((n, g) => n + g.items.filter((i) => an.has(i.href)).length, 0);
  const doiAn = (href: string) =>
    setAn((cu) => {
      const moi = new Set(cu);
      if (moi.has(href)) moi.delete(href);
      else if (soAn >= tongMuc - 1) {
        toast.error("Phải giữ lại ít nhất 1 tab.");
        return cu;
      } else moi.add(href);
      return moi;
    });
  const xongSua = () =>
    batDauLuu(async () => {
      const r = await luuMenuAn([...an]);
      if (!r.ok) return void toast.error(r.error);
      setSua(false);
      toast.success(soAn ? `Đã lưu menu · ẩn ${soAn} tab` : "Đã lưu menu · hiện đủ tab");
      router.refresh();
    });
  const [moThem, setMoThem] = useState(false);
  const dangO = (href: string) =>
    pathname === href || (href !== "/" && pathname.startsWith(href + "/"));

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
   * DẢI BIỂU TƯỢNG 72px dưới 1280px (25/09/2026 — chủ: "tối ưu giao diện cho tất cả
   * các nền tảng", đưa ảnh Pancake làm mẫu). Đo trên iPad ngang 1194px: thanh bên 256px
   * làm khung chat hộp thư chỉ còn ~190px cao, xem được đúng 2 tin.
   *
   * HAI cây DOM, CSS chọn theo bề rộng — KHÔNG đo màn bằng JS: đo bằng JS thì lần vẽ đầu
   * luôn ra cây sai rồi nháy sang cây đúng, ở mọi lần mở trang.
   * Nhóm GẤP ("Thêm", 11 màn dùng thưa) không trải thành 11 biểu tượng giống nhau không
   * ai nhận ra, mà gom vào MỘT nút mở danh sách có chữ.
   */
  const nhomRail = groups.filter((g) => !g.thuGon);
  const mucThem = groups.filter((g) => g.thuGon).flatMap((g) => g.items);
  const dangTrongThem = mucThem.some(({ href }) => dangO(href));

  const railItem = ({ href, label, Icon }: NavItem) => {
    const active = dangO(href);
    const badge = badgeFor(href);
    return (
      <Link
        key={href}
        href={href}
        onClick={onNavigate}
        // Không có chữ nào hiện ra: title để di chuột thấy tên, aria-label cho trình đọc.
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
              "ring-sidebar absolute -top-1 -right-1 inline-flex min-w-4 items-center justify-center rounded-full px-1 py-0.5 font-mono text-[9px] leading-none font-semibold tabular-nums ring-2",
              badge.cls,
            )}
          >
            {badge.n > 99 ? "99+" : badge.n}
          </span>
        )}
      </Link>
    );
  };

  const railNav = (
    <nav className="flex flex-col items-center gap-1 xl:hidden" aria-label="Điều hướng">
      {nhomRail.map((g, gi) => (
        <div key={g.title ?? gi} className="flex flex-col items-center gap-1">
          {/* Vạch ngăn nhóm thay cho tiêu đề nhóm — ở 72px không còn chỗ cho chữ. */}
          {gi > 0 && <span className="bg-sidebar-foreground/12 my-1 h-px w-6" aria-hidden />}
          {g.items.map(railItem)}
        </div>
      ))}
      {mucThem.length > 0 && (
        <Popover open={moThem} onOpenChange={setMoThem}>
          <PopoverTrigger asChild>
            <button
              type="button"
              title={`Thêm · ${mucThem.length} màn`}
              aria-label={`Thêm ${mucThem.length} màn`}
              className={cn(
                "mt-1 flex size-11 shrink-0 items-center justify-center rounded-2xl transition-all",
                dangTrongThem
                  ? "bg-white/[0.12] text-sidebar-accent-foreground ring-1 ring-white/18"
                  : "text-sidebar-foreground/78 hover:bg-white/[0.09] hover:text-sidebar-accent-foreground",
              )}
            >
              <Ellipsis className="size-5" aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent side="right" align="end" className="w-56 gap-0.5 p-1.5">
            {mucThem.map(({ href, label, Icon }) => (
              <Link
                key={href}
                href={href}
                onClick={() => {
                  setMoThem(false);
                  onNavigate?.();
                }}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm pointer-coarse:min-h-11",
                  dangO(href)
                    ? "bg-primary text-primary-foreground font-semibold"
                    : "hover:bg-muted",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{label}</span>
              </Link>
            ))}
          </PopoverContent>
        </Popover>
      )}
    </nav>
  );

  return (
    <>
      {!dayDu && railNav}
      <nav
        className={cn("flex-col gap-1", dayDu ? "flex" : "hidden xl:flex")}
        aria-label="Điều hướng"
      >
      {groups.map((group, gi) => {
        const dangTrong = group.items.some(
          ({ href }) => pathname === href || pathname.startsWith(href + "/"),
        );
        const Wrap: React.ElementType = group.thuGon ? "details" : "div";
        const wrapProps = group.thuGon ? { open: sua || dangTrong || undefined } : {};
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
              if (sua) {
                const daAn = an.has(href);
                return (
                  <button
                    key={href}
                    type="button"
                    onClick={() => doiAn(href)}
                    aria-pressed={!daAn}
                    title={daAn ? "Bấm để hiện lại tab này" : "Bấm để ẩn tab này"}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition-all pointer-coarse:min-h-11",
                      daAn
                        ? "text-sidebar-foreground/40 hover:bg-white/[0.06]"
                        : "text-sidebar-foreground/85 bg-white/[0.04] hover:bg-white/[0.09]",
                    )}
                  >
                    <Icon className="size-4.5 shrink-0" aria-hidden />
                    <span className={cn("min-w-0 flex-1 truncate", daAn && "line-through")}>{label}</span>
                    {daAn ? (
                      <EyeOff className="size-4 shrink-0" aria-label="Đang ẩn" />
                    ) : (
                      <Eye className="text-primary size-4 shrink-0" aria-label="Đang hiện" />
                    )}
                  </button>
                );
              }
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
      <div className="mt-3 flex flex-wrap items-center gap-1.5 px-1 pb-2">
        {sua ? (
          <>
            <button
              type="button"
              onClick={xongSua}
              disabled={dangLuu}
              className="bg-primary text-primary-foreground inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
            >
              <Check className="size-3.5" aria-hidden /> {dangLuu ? "Đang lưu…" : "Xong"}
            </button>
            {soAn > 0 && (
              <button
                type="button"
                onClick={() => setAn(new Set())}
                className="text-sidebar-foreground/70 hover:text-sidebar-foreground inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs hover:bg-white/[0.08]"
              >
                <RotateCcw className="size-3.5" aria-hidden /> Hiện tất cả
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setAn(new Set(menuAn ?? []));
                setSua(false);
              }}
              className="text-sidebar-foreground/60 hover:text-sidebar-foreground rounded-xl px-2.5 py-1.5 text-xs hover:bg-white/[0.08]"
            >
              Huỷ
            </button>
            <p className="text-sidebar-foreground/50 w-full px-1 pt-1 text-[11px] leading-snug">
              Bấm vào tab để ẩn / hiện lại. Tab ẩn vẫn mở được bằng ô tìm (Ctrl+K).
            </p>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setSua(true)}
            className="text-sidebar-foreground/55 hover:text-sidebar-foreground inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs hover:bg-white/[0.08]"
          >
            <Pencil className="size-3.5" aria-hidden /> Sửa menu
            {soAn > 0 && <span className="text-sidebar-foreground/40">· {soAn} tab đang ẩn</span>}
          </button>
        )}
      </div>
      </nav>
    </>
  );
}
