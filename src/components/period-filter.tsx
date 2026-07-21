import { PERIOD_OPTIONS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/date-field";

/**
 * Bộ lọc kỳ dùng chung cho báo cáo (GET form): preset Hôm nay/Tuần/Tháng/Quý/Năm
 * + Tùy chọn (from/to). from/to chỉ áp dụng khi chọn "Tùy chọn".
 */
export function PeriodFilter({
  period,
  from,
  to,
}: {
  period: string;
  from?: string;
  to?: string;
}) {
  return (
    <form method="GET" className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-0.5">
        <span className="text-muted-foreground text-[11px]">Kỳ</span>
        <select
          name="period"
          defaultValue={period}
          className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm outline-none focus-visible:ring-2 pointer-coarse:h-11"
        >
          {PERIOD_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-0.5">
        <span className="text-muted-foreground text-[11px]">Từ (tùy chọn)</span>
        <DateField name="from" defaultValue={from ?? ""} className="w-[150px]" />
      </label>
      <label className="flex flex-col gap-0.5">
        <span className="text-muted-foreground text-[11px]">đến</span>
        <DateField name="to" defaultValue={to ?? ""} className="w-[150px]" />
      </label>
      <Button type="submit" size="sm" className="h-9 pointer-coarse:h-11">
        Lọc
      </Button>
    </form>
  );
}
