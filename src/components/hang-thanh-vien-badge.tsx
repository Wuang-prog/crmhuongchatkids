import { Gem } from "lucide-react";
import { hangThanhVien } from "@/lib/hang-thanh-vien";
import { cn } from "@/lib/utils";

const MAU: Record<string, string> = {
  silver: "bg-slate-200 text-slate-700 ring-slate-400/40 dark:bg-slate-700 dark:text-slate-100",
  gold: "bg-amber-100 text-amber-800 ring-amber-500/40 dark:bg-amber-900/50 dark:text-amber-200",
  diamond: "bg-sky-100 text-sky-800 ring-sky-500/40 dark:bg-sky-900/50 dark:text-sky-200",
};

/**
 * Nhãn HẠNG THÀNH VIÊN (29/09/2026): "Gold · -10%". Dưới 5tr không hiện gì. Chỉ hiện hạng
 * + % giảm — KHÔNG hiện tổng tiền (người không được xem tiền vẫn cần biết để áp giảm giá).
 */
export function HangThanhVienBadge({
  tongMua,
  className,
}: {
  tongMua: number | null | undefined;
  className?: string;
}) {
  const h = hangThanhVien(tongMua);
  if (!h) return null;
  return (
    <span
      title={`Hạng thành viên ${h.ten} — giảm ${h.giam}% khi lên đơn`}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[10px] font-bold ring-1 ring-inset",
        MAU[h.khoa],
        className,
      )}
    >
      <Gem className="size-3" aria-hidden />
      {h.ten} · -{h.giam}%
    </span>
  );
}
