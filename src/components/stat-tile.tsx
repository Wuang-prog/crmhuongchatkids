import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { CountUp } from "@/components/count-up";

/**
 * KPI tile chuẩn cho các dashboard (tổng quan/báo cáo/ads): icon tint + micro-label
 * + số lớn tabular + sub tùy chọn. Depth (tactile) + hover-lift nhẹ; tile `accent` có
 * vệt sheen "lấp lánh" khi hover. Truyền `count` để số ĐẾM NHẢY lúc vào màn.
 */
export function StatTile({
  icon: Icon,
  label,
  value,
  count,
  countFormat = "int",
  sub,
  accent,
  tone = "primary",
}: {
  icon?: LucideIcon;
  label: string;
  /** Chuỗi đã format sẵn (khi không muốn count-up). */
  value?: string;
  /** Số thô để ĐẾM NHẢY khi vào màn (ưu tiên hơn `value` nếu có). */
  count?: number;
  countFormat?: "int" | "money" | "moneyCompact";
  sub?: React.ReactNode;
  accent?: boolean;
  tone?: "primary" | "amber" | "green" | "muted" | "red";
}) {
  const toneCls =
    tone === "amber"
      ? "bg-accent-warm/12 text-accent-warm"
      : tone === "green"
        ? "bg-status-chot/12 text-status-chot"
        : tone === "red"
          ? "bg-status-bo/14 text-status-bo"
          : tone === "muted"
            ? "bg-muted text-muted-foreground"
            : "bg-primary/10 text-primary";
  return (
    <div
      className={cn(
        "from-card to-muted/40 ring-foreground/10 hc-lift flex flex-col gap-1.5 rounded-xl bg-gradient-to-b px-4 py-3 shadow-tactile ring-1 hover:shadow-tactile-lifted",
        accent && "hc-sheen",
      )}
    >
      <div className="flex items-center gap-2">
        {Icon && (
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg shadow-[inset_0_1px_0_oklch(1_0_0/0.1)] ring-1 ring-inset ring-white/5",
              toneCls,
            )}
          >
            <Icon className="size-4" aria-hidden />
          </span>
        )}
        <span className="text-muted-foreground/80 truncate text-[11px] font-medium tracking-[0.02em] uppercase">
          {label}
        </span>
      </div>
      <p
        className={cn(
          "font-heading text-2xl leading-none font-semibold tracking-[-0.01em] tabular-nums sm:text-[1.75rem]",
          accent && "text-accent-warm",
        )}
      >
        {count !== undefined ? (
          <CountUp value={count} format={countFormat} />
        ) : (
          value
        )}
      </p>
      {sub && (
        <p className="text-muted-foreground text-xs tabular-nums">{sub}</p>
      )}
    </div>
  );
}
