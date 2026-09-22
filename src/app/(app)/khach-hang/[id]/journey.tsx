import {
  BadgeCheck,
  Check,
  HeartHandshake,
  Inbox,
  PhoneCall,
  Repeat2,
  Truck,
  UserRoundPlus,
  type LucideIcon,
} from "lucide-react";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BuocHanhTrinh } from "@/lib/hanh-trinh-khach";

const ICON: Record<BuocHanhTrinh["key"], LucideIcon> = {
  lead: Inbox,
  chia: UserRoundPlus,
  goi: PhoneCall,
  chot: BadgeCheck,
  giao: Truck,
  cham: HeartHandshake,
  tai_mua: Repeat2,
};

/**
 * Dòng thời gian 7 mốc — ngang trên desktop, dọc trên điện thoại. Mốc đã qua: nền chủ
 * đạo + dấu tick; mốc hiện tại: viền đậm + nhãn đậm; mốc sắp tới: mờ.
 */
export function Journey({ buoc }: { buoc: BuocHanhTrinh[] }) {
  return (
    <ol className="grid grid-cols-1 gap-3 sm:grid-cols-4 lg:grid-cols-7 lg:gap-1">
      {buoc.map((b, i) => {
        const Icon = ICON[b.key];
        const xong = b.trangThai === "xong";
        const hienTai = b.trangThai === "hien_tai";
        return (
          <li key={b.key} className="relative flex gap-3 lg:flex-col lg:items-center lg:gap-1.5 lg:text-center">
            {/* Đường nối giữa các mốc (desktop) */}
            {i < buoc.length - 1 && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-5 left-[calc(50%+22px)] hidden h-px w-[calc(100%-44px)] lg:block",
                  xong ? "bg-primary/50" : "bg-border",
                )}
              />
            )}
            <span
              className={cn(
                "relative flex size-10 shrink-0 items-center justify-center rounded-full ring-1 ring-inset",
                xong && "bg-primary text-primary-foreground ring-primary/30",
                hienTai && "bg-primary/12 text-primary ring-primary/50 ring-2",
                !xong && !hienTai && "bg-muted text-muted-foreground/60 ring-border",
              )}
            >
              {xong ? <Check className="size-4" aria-hidden /> : <Icon className="size-4" aria-hidden />}
            </span>
            <span className="min-w-0">
              <span
                className={cn(
                  "block text-xs",
                  hienTai ? "text-foreground font-semibold" : xong ? "font-medium" : "text-muted-foreground",
                )}
              >
                {b.label}
              </span>
              <span className="text-muted-foreground block text-[11px] tabular-nums">
                {b.luc ? formatDate(b.luc) : "—"}
              </span>
              {b.moTa && (
                <span className="text-muted-foreground block truncate text-[11px]" title={b.moTa}>
                  {b.moTa}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
