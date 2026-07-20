import {
  CircleDashed,
  PackageCheck,
  RotateCcw,
  Truck,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type ShippingStatusValue =
  | "cho_xac_nhan"
  | "da_xac_nhan"
  | "dang_giao"
  | "da_giao"
  | "tra_hang"
  | "huy";

// Màu tái dùng token status/accent sẵn có (đã đạt AA + CVD) — không thêm hệ màu mới.
export const SHIPPING_META: Record<
  ShippingStatusValue,
  { label: string; Icon: LucideIcon; cssVar: string }
> = {
  cho_xac_nhan: { label: "Chờ xác nhận", Icon: CircleDashed, cssVar: "--status-cho-chia" },
  da_xac_nhan: { label: "Đã xác nhận", Icon: PackageCheck, cssVar: "--status-moi" },
  dang_giao: { label: "Đang giao", Icon: Truck, cssVar: "--accent-warm" },
  da_giao: { label: "Đã giao", Icon: PackageCheck, cssVar: "--status-chot" },
  tra_hang: { label: "Trả hàng", Icon: RotateCcw, cssVar: "--status-hen-lai" },
  huy: { label: "Hủy", Icon: XCircle, cssVar: "--status-bo" },
};

export function ShippingBadge({
  status,
  mock,
  className,
}: {
  status: ShippingStatusValue;
  mock?: boolean;
  className?: string;
}) {
  const meta = SHIPPING_META[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
      style={{
        color: `var(${meta.cssVar})`,
        backgroundColor: `color-mix(in oklab, var(${meta.cssVar}) 10%, transparent)`,
        borderColor: `color-mix(in oklab, var(${meta.cssVar}) 30%, transparent)`,
      }}
    >
      <Truck className="size-3" aria-hidden />
      {meta.label}
      {mock && <span className="opacity-60">· thử</span>}
    </span>
  );
}
