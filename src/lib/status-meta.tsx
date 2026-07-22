import {
  AlarmClock,
  BadgeCheck,
  Inbox,
  PackageCheck,
  PhoneCall,
  Sparkles,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export const LEAD_STATUSES = [
  "cho_chia",
  "moi",
  "dang_goi",
  "hen_lai",
  "chot",
  "len_don",
  "bo",
] as const;

export type LeadStatusValue = (typeof LEAD_STATUSES)[number];

// Màu + icon + label — không bao giờ chỉ dựa màu (mù màu nhẹ vẫn phân biệt được)
export const STATUS_META: Record<
  LeadStatusValue,
  { label: string; Icon: LucideIcon; cssVar: string }
> = {
  cho_chia: { label: "Chưa chia", Icon: Inbox, cssVar: "--status-cho-chia" },
  moi: { label: "Mới", Icon: Sparkles, cssVar: "--status-moi" },
  dang_goi: { label: "Đang gọi", Icon: PhoneCall, cssVar: "--status-dang-goi" },
  hen_lai: { label: "Hẹn lại", Icon: AlarmClock, cssVar: "--status-hen-lai" },
  chot: { label: "Chốt", Icon: BadgeCheck, cssVar: "--status-chot" },
  len_don: { label: "Lên đơn", Icon: PackageCheck, cssVar: "--status-len-don" },
  bo: { label: "Bỏ", Icon: XCircle, cssVar: "--status-bo" },
};

export function StatusBadge({
  status,
  className,
}: {
  status: LeadStatusValue;
  className?: string;
}) {
  const meta = STATUS_META[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
      style={{
        color: `var(${meta.cssVar})`,
        backgroundColor: `color-mix(in oklab, var(${meta.cssVar}) 13%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, var(${meta.cssVar}) 24%, transparent)`,
      }}
    >
      <meta.Icon className="size-3" aria-hidden />
      {meta.label}
    </span>
  );
}
