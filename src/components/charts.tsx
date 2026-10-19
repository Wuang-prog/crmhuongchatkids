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
import { BarChart3 } from "lucide-react";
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

/**
 * NHÃN TRỤC TỰ VẼ (19/10/2026 — tăng tốc). Nhãn mặc định của recharts đo chữ bằng cách chèn
 * <span> vào trang rồi getBoundingClientRect cho TỪNG nhãn (để chọn nhãn nào hiện + ngắt dòng):
 * mỗi lần đo bắt trình duyệt tính lại bố cục cả trang. Đo trên Dashboard điện thoại: 2,2 giây
 * chặn trang (CPU chậm ×4). Tự vẽ <text> + tự chọn khoảng cách nhãn theo số điểm = không đo gì.
 */
function NhanTruc(p: {
  x?: number;
  y?: number;
  payload?: { value?: string | number };
  anchor: "middle" | "end";
  fmt?: (v: number) => string;
}) {
  const v = p.payload?.value ?? "";
  return (
    <text
      x={p.x}
      y={p.y}
      dy={p.anchor === "middle" ? 12 : 4}
      dx={p.anchor === "end" ? -4 : 0}
      textAnchor={p.anchor}
      fill="var(--muted-foreground)"
      fontSize={11}
    >
      {p.fmt ? p.fmt(Number(v)) : String(v)}
    </text>
  );
}

/** Trục X: hiện tối đa ~8 nhãn, cách đều — không đo chữ. */
function trucX(n: number) {
  return { ...AXIS, interval: n > 12 ? Math.ceil(n / 8) - 1 : 0, tick: <NhanTruc anchor="middle" /> };
}

/** Trục Y: vài vạch, hiện hết — không đo chữ. */
function trucY(fmt?: (v: number) => string) {
  return { ...AXIS, interval: 0, tick: <NhanTruc anchor="end" fmt={fmt} /> };
}

/** Lưới nền: hairline 1px SOLID, 1 bậc lệch nền (dataviz — không nét đứt). */
const GRID = {
  stroke: "var(--border)",
  vertical: false as const,
};

/** Trạng thái rỗng chuẩn cho chart — giữ đúng chiều cao nên layout không nhảy. */
function ChartEmpty({ height }: { height: number }) {
  return (
    <div
      className="text-muted-foreground flex flex-col items-center justify-center gap-1.5 text-sm"
      style={{ height }}
    >
      <BarChart3 className="size-5 opacity-50" aria-hidden />
      <span>Chưa có dữ liệu để vẽ</span>
    </div>
  );
}

/** True khi không có điểm nào hoặc mọi series đều bằng 0 (chart sẽ rỗng). */
function allZero(
  data: Record<string, number | string>[],
  keys: string[],
): boolean {
  return (
    data.length === 0 ||
    data.every((d) => keys.every((k) => !Number(d[k] ?? 0)))
  );
}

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
  if (allZero(data, ["received", "closed"])) return <ChartEmpty height={200} />;
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} margin={{ top: 4, right: 4, left: -18, bottom: 0 }} barGap={2}>
        <defs>
          <BarGradient id="bar-received" color="var(--chart-1)" />
          <BarGradient id="bar-closed" color="var(--status-chot)" />
        </defs>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="label" {...trucX(data.length)} />
        <YAxis allowDecimals={false} {...trucY()} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)" }} />
        <Legend
          formatter={(v: string) => (
            <span className="text-muted-foreground text-xs">{v}</span>
          )}
        />
        <Bar
          dataKey="received"
          name="Lead nhận"
          fill="url(#bar-received)"
          radius={[5, 5, 0, 0]}
          maxBarSize={18}
          isAnimationActive
          animationDuration={850}
          animationEasing="ease-out"
        />
        <Bar
          dataKey="closed"
          name="Chốt"
          fill="url(#bar-closed)"
          radius={[5, 5, 0, 0]}
          maxBarSize={18}
          isAnimationActive
          animationDuration={850}
          animationEasing="ease-out"
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

/**
 * ĐƠN CHỐT THEO THÁNG — TẤT CẢ NGUỒN (đơn từ quảng cáo + đơn khách cũ nhập từ Nhanh).
 *
 * 11/08/2026 — biểu đồ "Lead nhận vs chốt" bên trên chỉ vẽ lead QUẢNG CÁO, mà CRM mới
 * nhận lead từ 14/07/2026, nên 10 tháng trước đó trống trơn. Sếp nhìn vào tưởng số liệu
 * sai/mất — trong khi thực tế các tháng đó có đơn thật và rất lớn (10/2025: 558 đơn,
 * 982 triệu). Biểu đồ này vẽ đủ mọi tháng để dùng khi lên mục tiêu.
 */
export function MonthlyOrdersChart({
  data,
}: {
  data: { label: string; ads: number; cu: number }[];
}) {
  if (allZero(data, ["ads", "cu"])) return <ChartEmpty height={200} />;
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} margin={{ top: 4, right: 4, left: -18, bottom: 0 }} barGap={2}>
        <defs>
          <BarGradient id="bar-ads" color="var(--chart-1)" />
          <BarGradient id="bar-cu" color="var(--status-chot)" />
        </defs>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="label" {...trucX(data.length)} />
        <YAxis allowDecimals={false} {...trucY()} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)" }} />
        <Legend
          formatter={(v: string) => (
            <span className="text-muted-foreground text-xs">{v}</span>
          )}
        />
        {/* Xếp chồng: chiều cao cột = TỔNG đơn chốt của tháng, nhìn phát biết ngay. */}
        <Bar
          dataKey="cu"
          stackId="don"
          name="Đơn khách cũ"
          fill="url(#bar-cu)"
          maxBarSize={18}
          isAnimationActive
          animationDuration={850}
          animationEasing="ease-out"
        />
        <Bar
          dataKey="ads"
          stackId="don"
          name="Đơn từ quảng cáo"
          fill="url(#bar-ads)"
          radius={[5, 5, 0, 0]}
          maxBarSize={18}
          isAnimationActive
          animationDuration={850}
          animationEasing="ease-out"
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Gradient dọc cho bar: đỉnh sáng đầy → chân mờ dần → cảm giác cột kính bóng (glossy). */
function BarGradient({ id, color }: { id: string; color: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor={color} stopOpacity={1} />
      <stop offset="55%" stopColor={color} stopOpacity={0.82} />
      <stop offset="100%" stopColor={color} stopOpacity={0.42} />
    </linearGradient>
  );
}

/** Doanh số theo tháng — 1 series, tiêu đề ở ngoài đặt tên nên không cần legend. */
export function MonthlyRevenueChart({
  data,
}: {
  data: { label: string; revenue: number }[];
}) {
  if (allZero(data, ["revenue"])) return <ChartEmpty height={128} />;
  return (
    <ResponsiveContainer width="100%" height={128}>
      <BarChart data={data} margin={{ top: 4, right: 4, left: -6, bottom: 0 }}>
        <defs>
          <BarGradient id="bar-revenue" color="var(--accent-warm)" />
        </defs>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="label" {...trucX(data.length)} />
        <YAxis {...trucY((v) => formatMoneyCompact(v))} />
        <Tooltip content={<ChartTooltip money />} cursor={{ fill: "var(--muted)" }} />
        <Bar
          dataKey="revenue"
          name="Doanh số"
          fill="url(#bar-revenue)"
          radius={[5, 5, 0, 0]}
          maxBarSize={22}
          isAnimationActive
          animationDuration={850}
          animationEasing="ease-out"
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
  if (allZero(data, series.map((s) => s.key)))
    return <ChartEmpty height={200} />;
  return (
    <ResponsiveContainer width="100%" height={200}>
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
                <stop offset="0%" stopColor={c} stopOpacity={0.42} />
                <stop offset="55%" stopColor={c} stopOpacity={0.12} />
                <stop offset="98%" stopColor={c} stopOpacity={0} />
              </linearGradient>
            );
          })}
        </defs>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="label" {...trucX(data.length)} />
        <YAxis allowDecimals={false} {...trucY()} />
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
              strokeWidth={2.5}
              fill={`url(#fill-${s.key})`}
              dot={false}
              // Đường phát sáng NEON: quầng mờ theo màu series.
              style={{ filter: `drop-shadow(0 0 5px color-mix(in oklab, ${c} 60%, transparent))` }}
              activeDot={{
                r: 4,
                strokeWidth: 2,
                stroke: "var(--card)",
                style: { filter: `drop-shadow(0 0 5px ${c})` },
              }}
              isAnimationActive
          animationDuration={850}
          animationEasing="ease-out"
            />
          );
        })}
      </AreaChart>
    </ResponsiveContainer>
  );
}
