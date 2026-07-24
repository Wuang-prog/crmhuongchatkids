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
  // Màu chủ đạo mỗi tone → dùng cho quầng sáng + viền + chip + SỐ (rực rỡ, không đơn sắc).
  const toneVar =
    tone === "amber"
      ? "--accent-warm"
      : tone === "green"
        ? "--status-chot"
        : tone === "red"
          ? "--status-bo"
          : tone === "muted"
            ? "--muted-foreground"
            : "--primary";
  const cv = `var(${toneVar})`;
  return (
    <div
      className={cn(
        "hc-lift group/tile relative flex flex-col gap-1.5 overflow-hidden rounded-xl px-4 py-3 shadow-tactile",
        accent && "hc-sheen",
      )}
      style={{
        // Nền tile nhuốm nhẹ màu tone (không trắng phẳng) + viền màu tone → tương phản, rực.
        backgroundImage: `linear-gradient(to bottom, color-mix(in oklab, ${cv} 8%, var(--card)), color-mix(in oklab, ${cv} 3%, var(--card)))`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${cv} 26%, transparent), var(--tactile)`,
      }}
    >
      {/* Quầng màu ở góc — trên nền SÁNG dùng đậm-nhạt vừa phải, tránh bệt/lem. */}
      <span
        aria-hidden
        className="pointer-events-none absolute -top-10 -right-8 size-28 rounded-full opacity-[0.18] blur-2xl transition-opacity duration-300 group-hover/tile:opacity-30"
        style={{ background: cv }}
      />
      <div className="relative flex items-center gap-2">
        {Icon && (
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset"
            style={{
              backgroundColor: `color-mix(in oklab, ${cv} 16%, transparent)`,
              color: cv,
              // @ts-expect-error — biến CSS cho ring theo màu tone
              "--tw-ring-color": `color-mix(in oklab, ${cv} 30%, transparent)`,
            }}
          >
            <Icon className="size-4" aria-hidden />
          </span>
        )}
        <span className="text-muted-foreground truncate text-[11px] font-semibold tracking-[0.03em] uppercase">
          {label}
        </span>
      </div>
      {/* Số MÀU theo tone. Nền sáng: KHÔNG dùng text-shadow glow (chữ bị nhòe/bẩn) —
          độ nổi đến từ màu đậm + đậm nét. */}
      <p
        className="font-heading relative text-2xl leading-none font-bold tracking-[-0.01em] tabular-nums sm:text-[1.75rem]"
        style={{ color: cv }}
      >
        {count !== undefined ? (
          <CountUp value={count} format={countFormat} />
        ) : (
          value
        )}
      </p>
      {sub && (
        <p className="text-muted-foreground relative text-xs tabular-nums">{sub}</p>
      )}
    </div>
  );
}
