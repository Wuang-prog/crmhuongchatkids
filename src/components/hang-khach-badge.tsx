import {
  Crown,
  Heart,
  MessageCircle,
  Moon,
  ShoppingBag,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { HANG_META, type HangKhach } from "@/lib/hang-khach";

// Icon tách khỏi lib/hang-khach.ts để lib đó thuần TS (test/cron import không kéo React).
const ICON: Record<HangKhach, LucideIcon> = {
  vip: Crown,
  than_thiet: Heart,
  moi: ShoppingBag,
  tiem_nang: MessageCircle,
  rui_ro: TriangleAlert,
};

/**
 * Huy hiệu HẠNG KHÁCH — cùng kiểu với StatusBadge (màu + icon + chữ, không chỉ màu).
 * `nguDong` là cờ phụ: khách đã mua nhưng im lặng lâu, hiện thêm chip trăng khuyết.
 * Hạng "tiềm năng" là mặc định của mọi lead nên KHÔNG hiện (tránh rác trên card),
 * trừ khi `hienTiemNang`.
 */
export function HangKhachBadge({
  hang,
  nguDong,
  coDonHong,
  hienTiemNang,
  className,
}: {
  hang: HangKhach | null | undefined;
  nguDong?: boolean;
  /** VIP vẫn có đơn trả — cắm thêm chấm cảnh báo, không đổi màu hạng. */
  coDonHong?: boolean;
  hienTiemNang?: boolean;
  className?: string;
}) {
  if (!hang) return null;
  if (hang === "tiem_nang" && !hienTiemNang) return null;
  const meta = HANG_META[hang];
  const Icon = ICON[hang];
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <span
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap"
        title={meta.moTa}
        style={{
          color: `var(${meta.cssVar})`,
          backgroundColor: `color-mix(in oklab, var(${meta.cssVar}) 13%, transparent)`,
          boxShadow: `inset 0 0 0 1px color-mix(in oklab, var(${meta.cssVar}) 24%, transparent)`,
        }}
      >
        <Icon className="size-3" aria-hidden />
        {meta.label}
        {coDonHong && hang !== "rui_ro" && (
          <TriangleAlert
            className="text-status-bo size-3"
            aria-label="có đơn trả / hủy"
          />
        )}
      </span>
      {nguDong && (
        <span
          className="text-muted-foreground bg-muted inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap"
          title="Đã mua nhưng đơn cuối đã lâu"
        >
          <Moon className="size-3" aria-hidden />
          Ngủ đông
        </span>
      )}
    </span>
  );
}
