"use client";

import { useState } from "react";
import { LEAD_CATS, LEAD_CAT_LABEL, type LeadCat } from "@/lib/lead-category";
import { cn } from "@/lib/utils";

/**
 * MỤC 19 — thẻ lọc tiến độ: Chưa gọi · Chưa tư vấn · Đã tư vấn · Đã chốt.
 *
 * Thẻ lead được SERVER render sẵn (kèm data-cat) rồi truyền vào đây qua `children` —
 * nhờ vậy không phải serialize lại toàn bộ dữ liệu lead sang client. Component này chỉ
 * đặt data-lead-filter lên khung bọc; CSS ở globals.css ẩn thẻ không khớp.
 */
export function LeadFilter({
  counts,
  children,
}: {
  counts: Record<LeadCat, number>;
  children: React.ReactNode;
}) {
  const [active, setActive] = useState<LeadCat | "all">("all");
  const total = LEAD_CATS.reduce((s, c) => s + (counts[c] ?? 0), 0);

  const chip = (key: LeadCat | "all", label: string, n: number) => (
    <button
      key={key}
      type="button"
      onClick={() => setActive(key)}
      aria-pressed={active === key}
      className={cn(
        "focus-visible:ring-ring/40 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11",
        active === key
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
      <span className="tabular-nums opacity-80">{n}</span>
    </button>
  );

  return (
    <>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {chip("all", "Tất cả", total)}
        {LEAD_CATS.map((c) => chip(c, LEAD_CAT_LABEL[c], counts[c] ?? 0))}
      </div>
      <div
        data-lead-filter={active}
        // auto-FILL (không phải auto-fit): lọc còn 1 thẻ thì thẻ vẫn rộng ~320px,
        // không bị kéo giãn hết chiều ngang màn hình.
        className="hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(320px,1fr))] content-start"
      >
        {children}
      </div>
      {active !== "all" && (counts[active] ?? 0) === 0 && (
        <p className="text-muted-foreground mt-3 text-sm">
          Không có lead nào ở nhóm “{LEAD_CAT_LABEL[active]}”.
        </p>
      )}
    </>
  );
}
