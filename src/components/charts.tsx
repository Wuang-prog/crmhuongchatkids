"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoneyCompact } from "@/lib/format";
import { identityVar } from "@/lib/identity-colors";

type TooltipItem = {
  dataKey?: string | number;
  name?: string | number;
  color?: string;
  value?: number | string;
};

const AXIS = {
  tick: { fill: "var(--muted-foreground)", fontSize: 11 },
  axisLine: { stroke: "var(--border)" },
  tickLine: false as const,
};

function ChartTooltip({
  active,
  payload,
  label,
  money,
}: {
  active?: boolean;
  payload?: TooltipItem[];
  label?: string | number;
  money?: boolean;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-popover border-border rounded-lg border px-2.5 py-1.5 text-xs shadow-md">
      <p className="text-muted-foreground mb-1 font-medium">{label}</p>
      {payload.map((p, i) => (
        <p key={String(p.dataKey ?? i)} className="flex items-center gap-1.5">
          <span
            className="inline-block size-2 rounded-[2px]"
            style={{ background: p.color }}
            aria-hidden
          />
          <span className="text-muted-foreground">{p.name}:</span>
          <span className="font-mono font-medium tabular-nums">
            {money
              ? formatMoneyCompact(Number(p.value ?? 0))
              : Number(p.value ?? 0)}
          </span>
        </p>
      ))}
    </div>
  );
}

/** Bar đôi: lead nhận vs chốt theo tháng (2 series, cùng đơn vị = số lead). */
export function MonthlyLeadsChart({
  data,
}: {
  data: { label: string; received: number; closed: number }[];
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 4, right: 4, left: -18, bottom: 0 }} barGap={2}>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" {...AXIS} />
        <YAxis allowDecimals={false} {...AXIS} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)" }} />
        <Legend
          formatter={(v: string) => (
            <span className="text-muted-foreground text-xs">{v}</span>
          )}
        />
        <Bar
          dataKey="received"
          name="Lead nhận"
          fill="var(--chart-1)"
          radius={[4, 4, 0, 0]}
          maxBarSize={18}
          isAnimationActive={false}
        />
        <Bar
          dataKey="closed"
          name="Chốt"
          fill="var(--status-chot)"
          radius={[4, 4, 0, 0]}
          maxBarSize={18}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Doanh số theo tháng — 1 series, tiêu đề ở ngoài đặt tên nên không cần legend. */
export function MonthlyRevenueChart({
  data,
}: {
  data: { label: string; revenue: number }[];
}) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 4, right: 4, left: -6, bottom: 0 }}>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" {...AXIS} />
        <YAxis tickFormatter={(v: number) => formatMoneyCompact(v)} {...AXIS} />
        <Tooltip content={<ChartTooltip money />} cursor={{ fill: "var(--muted)" }} />
        <Bar
          dataKey="revenue"
          name="Doanh số"
          fill="var(--accent-warm)"
          radius={[4, 4, 0, 0]}
          maxBarSize={22}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Lead/ngày 30 ngày — mỗi project 1 series, màu theo thứ tự cố định chart-1..5. */
export function Daily30Chart({
  data,
  series,
}: {
  data: Record<string, number | string>[];
  series: { key: string; name: string }[];
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={data} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
        <defs>
          {series.map((s) => {
            const c = `var(${identityVar(s.key.replace(/^p/, ""))})`;
            return (
              <linearGradient
                key={s.key}
                id={`fill-${s.key}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={c} stopOpacity={0.35} />
                <stop offset="95%" stopColor={c} stopOpacity={0.02} />
              </linearGradient>
            );
          })}
        </defs>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" {...AXIS} interval="preserveStartEnd" minTickGap={24} />
        <YAxis allowDecimals={false} {...AXIS} />
        <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--border)" }} />
        {series.length > 1 && (
          <Legend
            formatter={(v: string) => (
              <span className="text-muted-foreground text-xs">{v}</span>
            )}
          />
        )}
        {series.map((s) => {
          const c = `var(${identityVar(s.key.replace(/^p/, ""))})`;
          return (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.name}
              stroke={c}
              strokeWidth={2}
              fill={`url(#fill-${s.key})`}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0 }}
              isAnimationActive={false}
            />
          );
        })}
      </AreaChart>
    </ResponsiveContainer>
  );
}
