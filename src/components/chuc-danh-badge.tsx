import { tenChucDanh } from "@/lib/chuc-danh-thuan";
import { cn } from "@/lib/utils";

/**
 * Nhãn chức danh đội bán (18/11/2026 — chủ: "NS để nền bạc, PS để nền vàng còn LS để nền đen").
 * Giao diện CRM nền tối → LS nền đen có viền + chữ vàng để không chìm. Class viết nguyên chuỗi cho Tailwind.
 */
const MAU: Record<string, string> = {
  NS: "bg-[#c9ced6] text-[#1d2430] border-[#e3e7ec]",
  PS: "bg-[#d4af37] text-[#2a1f00] border-[#f0d77a]",
  LS: "bg-[#0b0b0c] text-[#e8c766] border-[#e8c766]/60",
};

export function ChucDanhBadge({ ma, doanhThu, className }: { ma: string; doanhThu?: number; className?: string }) {
  const ten = tenChucDanh(ma);
  return (
    <span
      title={doanhThu != null ? `${ten} · doanh thu tháng trước ${Math.round(doanhThu).toLocaleString("vi-VN")}₫` : ten}
      aria-label={`Chức danh ${ten}`}
      className={cn(
        "inline-flex shrink-0 items-center rounded border px-1.5 py-px font-mono text-[10px] leading-4 font-bold tracking-[0.06em]",
        MAU[ma] ?? MAU.NS,
        className,
      )}
    >
      {ma}
    </span>
  );
}
