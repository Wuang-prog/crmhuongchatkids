import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * KPI tile chuẩn cho các dashboard (tổng quan/báo cáo/ads): icon tint + micro-label
 * + số lớn tabular + sub tùy chọn. Depth nhẹ (hairline ring + shadow-xs) theo hệ Cobalt.
 */
export function StatTile({
  icon: Icon,
  label,
  value,
  sub,
  accent,
  tone = "primary",
}: {
  icon?: LucideIcon;
  label: string;
  value: string;
  sub?: React.ReactNode;
  accent?: boolean;
  tone?: "primary" | "amber" | "green" | "muted";
}) {
  const toneCls =
    tone === "amber"
      ? "bg-accent-warm/12 text-accent-warm"
      : tone === "green"
        ? "bg-status-chot/12 text-status-chot"
        : tone === "muted"
          ? "bg-muted text-muted-foreground"
          : "bg-primary/10 text-primary";
  return (
    <div className="from-card to-muted/40 ring-foreground/10 rounded-xl bg-gradient-to-b p-3.5 shadow-tactile ring-1">
      <div className="flex items-center gap-2">
        {Icon && (
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-lg",
              toneCls,
            )}
          >
            <Icon className="size-4" aria-hidden />
          </span>
        )}
        <span className="text-muted-foreground truncate text-xs font-medium">
          {label}
        </span>
      </div>
      <p
        className={cn(
          "font-heading mt-2.5 text-3xl leading-none font-semibold tabular-nums",
          accent && "text-accent-warm",
        )}
      >
        {value}
      </p>
      {sub && (
        <p className="text-muted-foreground mt-1.5 text-xs tabular-nums">{sub}</p>
      )}
    </div>
  );
}
