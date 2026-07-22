import {
  ArrowLeftRight,
  CircleDashed,
  HeartHandshake,
  MessageSquareText,
  PhoneCall,
  Repeat2,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { timeAgo } from "@/lib/format";
import type {
  LeadInteraction,
  WorkActivityType,
} from "@/lib/lead-interactions";
import { NoteThread } from "@/components/note-thread";
import { cn } from "@/lib/utils";

const META: Record<WorkActivityType, { label: string; Icon: LucideIcon }> = {
  goi: { label: "Đã gọi", Icon: PhoneCall },
  note: { label: "Ghi chú", Icon: MessageSquareText },
  doi_trang_thai: { label: "Cập nhật", Icon: ArrowLeftRight },
  cham_soc: { label: "Chăm sóc", Icon: HeartHandshake },
  len_don: { label: "Lên đơn", Icon: Truck },
  tai_mua: { label: "Tái mua", Icon: Repeat2 },
};

/** Lead đã có ai đó xử lý chưa (có hoạt động làm việc gần nhất). */
export function isTouched(it: LeadInteraction | undefined): boolean {
  return Boolean(it?.lastType);
}

/**
 * Dòng dấu hiệu tương tác trên card lead: badge "đã gọi/ghi chú… · Xh trước" HOẶC
 * chip "Chưa xử lý" (nhìn lướt biết lead nào bị bỏ quên) + note mới nhất (cắt 1 dòng,
 * hover xem đủ qua title). Component thuần — chạy được cả server lẫn client.
 */
export function LeadActivityMeta({
  interaction,
  leadId,
  showNote = true,
  className,
}: {
  interaction: LeadInteraction | undefined;
  leadId: number;
  showNote?: boolean;
  className?: string;
}) {
  const it = interaction;
  const m = it?.lastType ? META[it.lastType] : null;
  const callCount = it?.callCount ?? 0;

  return (
    <div className={cn("mt-1 space-y-1", className)}>
      <div className="flex flex-wrap items-center gap-1.5">
        {m && it?.lastAt ? (
          <span className="bg-primary/10 text-primary inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium">
            <m.Icon className="size-3" aria-hidden />
            {m.label} · {timeAgo(it.lastAt)}
          </span>
        ) : (
          <span className="text-muted-foreground/70 bg-muted inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium">
            <CircleDashed className="size-3" aria-hidden />
            Chưa xử lý
          </span>
        )}
        {callCount > 0 && (
          <span
            className="text-status-dang-goi inline-flex items-center gap-1 text-[11px] font-medium tabular-nums"
            title={`Đã bấm gọi khách này ${callCount} lần`}
          >
            <PhoneCall className="size-3" aria-hidden />
            đã gọi {callCount} lần
          </span>
        )}
      </div>
      {showNote && (it?.lastNote || callCount > 0) && (
        <NoteThread leadId={leadId} preview={it?.lastNote ?? null} />
      )}
    </div>
  );
}
