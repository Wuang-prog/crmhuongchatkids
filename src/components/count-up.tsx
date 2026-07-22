"use client";

import { useEffect, useRef, useState } from "react";
import { formatMoney, formatMoneyCompact } from "@/lib/format";

const intFmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

function render(n: number, format: "int" | "money" | "moneyCompact"): string {
  if (format === "money") return formatMoney(n);
  if (format === "moneyCompact") return formatMoneyCompact(n);
  return intFmt.format(n);
}

/**
 * Số đếm nhảy 0 → value (easeOutCubic) khi vào màn — "sinh khí" cho KPI. Client-only,
 * tôn trọng reduced-motion (nhảy thẳng kết quả). Không nhận hàm format qua boundary
 * (RSC cấm) → chọn format bằng chuỗi variant, tự import helper tiền ở tầng client.
 */
export function CountUp({
  value,
  format = "int",
  durationMs = 850,
  className,
}: {
  value: number;
  format?: "int" | "money" | "moneyCompact";
  durationMs?: number;
  className?: string;
}) {
  const [n, setN] = useState(value);
  const [seenValue, setSeenValue] = useState(value);
  const raf = useRef<number | undefined>(undefined);

  // Prop đổi (router.refresh mang số mới về) → đồng bộ NGAY trong render, đúng pattern
  // "adjusting state when a prop changes" của React. Nhờ vậy nhánh reduced-motion bên
  // dưới không cần setState trong effect nữa mà số vẫn luôn đúng.
  if (seenValue !== value) {
    setSeenValue(value);
    setN(value);
  }

  useEffect(() => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // Không đếm (reduced-motion / số 0 / NaN): giá trị đúng đã nằm sẵn trong state
    // (useState(value) + key đổi theo value ở chỗ dùng) → KHÔNG setState trong effect
    // (gây cascading render, eslint react-hooks/set-state-in-effect).
    if (reduce || !Number.isFinite(value) || value === 0) return;
    const start = performance.now();
    const from = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setN(Math.round(from + (value - from) * eased));
      if (t < 1) raf.current = requestAnimationFrame(tick);
      else setN(value);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [value, durationMs]);

  return (
    <span className={className} suppressHydrationWarning>
      {render(n, format)}
    </span>
  );
}
