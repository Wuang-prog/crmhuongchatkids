"use client";

import { useState } from "react";
import { PERIOD_OPTIONS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/date-field";

/**
 * Bộ lọc kỳ dùng chung cho báo cáo (GET form): preset Hôm nay/Tuần/Tháng/Quý/Năm
 * + Tùy chọn (from/to). from/to chỉ áp dụng khi ô "Kỳ" = "Tùy chọn".
 *
 * 03/09/2026 — GÕ NGÀY LÀ TỰ NHẢY SANG "Tùy chọn".
 * Trước đây đây là server component: người dùng gõ Từ/đến rồi bấm Lọc, nhưng ô "Kỳ" vẫn
 * đang là "Tháng này" → `resolvePeriod` bỏ qua from/to KHÔNG MỘT LỜI NÀO và trả về cả
 * tháng. Báo cáo hiện ra số của kỳ khác hẳn kỳ người ta vừa nhập, mà mọi thứ trên màn
 * nhìn như đã lọc đúng. Nay ô "Kỳ" thành có điều khiển và tự chuyển sang "Tùy chọn" ngay
 * khi chạm vào ngày — không cần nhớ luật ngầm nào nữa.
 */
export function PeriodFilter({
  period,
  from,
  to,
  giuThem,
}: {
  period: string;
  from?: string;
  to?: string;
  /** Tham số khác của trang phải GIỮ LẠI khi bấm Lọc (vd đang lọc theo nhân viên).
   *  Thiếu cái này thì bấm Lọc là bộ lọc kia bay mất mà không ai nói gì. */
  giuThem?: Record<string, string | undefined>;
}) {
  const [ky, setKy] = useState(period);
  /** Chạm vào ngày = có ý lọc theo khoảng → ép kỳ về "custom" để ngày được dùng thật. */
  const chamNgay = () => setKy("custom");

  return (
    <form method="GET" className="flex flex-wrap items-end gap-2">
      {Object.entries(giuThem ?? {}).map(([k, v]) =>
        v ? <input key={k} type="hidden" name={k} value={v} /> : null,
      )}
      <label className="flex flex-col gap-0.5">
        <span className="text-muted-foreground text-[11px]">Kỳ</span>
        <select
          name="period"
          value={ky}
          onChange={(e) => setKy(e.target.value)}
          className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 pointer-coarse:h-11"
        >
          {PERIOD_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-0.5">
        <span className="text-muted-foreground text-[11px]">Từ</span>
        <DateField
          name="from"
          defaultValue={from ?? ""}
          className="w-[150px]"
          onChange={chamNgay}
        />
      </label>
      <label className="flex flex-col gap-0.5">
        <span className="text-muted-foreground text-[11px]">đến</span>
        <DateField
          name="to"
          defaultValue={to ?? ""}
          className="w-[150px]"
          onChange={chamNgay}
        />
      </label>
      <Button type="submit" size="sm" className="h-9 pointer-coarse:h-11">
        Lọc
      </Button>
    </form>
  );
}
