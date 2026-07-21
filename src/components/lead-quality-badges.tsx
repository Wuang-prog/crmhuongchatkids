import Link from "next/link";
import { Copy, PhoneOff } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DupSuspect } from "@/lib/lead-quality";

/** Chip cảnh báo chất lượng SĐT: không hợp lệ + nghi trùng (link tới lead kia). */
export function LeadQualityBadges({
  invalidPhone,
  dupOf,
  className,
}: {
  invalidPhone?: boolean;
  dupOf?: DupSuspect | null;
  className?: string;
}) {
  if (!invalidPhone && !dupOf) return null;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1", className)}>
      {invalidPhone && (
        <span className="text-accent-warm bg-accent-warm/12 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium">
          <PhoneOff className="size-3" aria-hidden />
          SĐT không hợp lệ
        </span>
      )}
      {dupOf && (
        <Link
          href={`/lead/${dupOf.id}`}
          className="text-destructive bg-destructive/10 hover:bg-destructive/15 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium"
          title={`Nghi trùng với lead #${dupOf.id} · ${dupOf.phone}`}
        >
          <Copy className="size-3" aria-hidden />
          nghi trùng
        </Link>
      )}
    </span>
  );
}
