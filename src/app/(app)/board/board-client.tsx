"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { GripVertical, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { ReturningBadge } from "@/app/(app)/queue/queue-client";
import {
  LEAD_STATUSES,
  STATUS_META,
  type LeadStatusValue,
} from "@/lib/status-meta";
import { formatMoneyCompact, timeAgo } from "@/lib/format";
import { LeadActivityMeta } from "@/components/lead-activity-meta";
import { PhoneChip } from "@/components/phone-chip";
import type { LeadInteraction } from "@/lib/lead-interactions";
import { cn } from "@/lib/utils";

export type BoardLead = {
  id: number;
  name: string;
  phone: string;
  value: number | null;
  status: LeadStatusValue;
  assigneeName: string | null;
  createdAt: string;
  returning: boolean;
  interaction?: LeadInteraction;
};

const RECALLABLE: LeadStatusValue[] = ["moi", "dang_goi", "hen_lai"];

function BoardCard({
  lead,
  dragging,
  handleProps,
  onRecall,
}: {
  lead: BoardLead;
  dragging?: boolean;
  handleProps?: React.HTMLAttributes<HTMLButtonElement>;
  onRecall?: () => void;
}) {
  const meta = STATUS_META[lead.status];
  const canRecallThis =
    !!onRecall && RECALLABLE.includes(lead.status) && !!lead.assigneeName;
  return (
    <div
      className={cn(
        "bg-card border-border hc-glow rounded-lg border p-2.5 shadow-tactile",
        dragging && "ring-primary shadow-tactile-lifted ring-2",
      )}
      style={{
        borderLeftColor: `var(${meta.cssVar})`,
        borderLeftWidth: 3,
      }}
    >
      <div className="flex items-start gap-1.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1">
            <Link
              href={`/lead/${lead.id}`}
              className="truncate text-sm font-medium underline-offset-2 hover:underline pointer-coarse:-my-1 pointer-coarse:py-1"
            >
              {lead.name}
            </Link>
            {lead.returning && <ReturningBadge />}
          </div>
          <PhoneChip leadId={lead.id} phone={lead.phone} variant="chip" className="mt-1" />
        </div>
        {canRecallThis && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRecall!();
            }}
            className="text-muted-foreground/70 hover:text-primary focus-visible:ring-ring/40 -m-1 flex shrink-0 items-center justify-center rounded p-1 focus-visible:ring-2 focus-visible:outline-none pointer-coarse:m-0 pointer-coarse:size-11"
            aria-label={`Thu hồi ${lead.name} về hàng chờ`}
            title="Thu hồi về hàng chờ"
          >
            <Undo2 className="size-4" aria-hidden />
          </button>
        )}
        <button
          type="button"
          {...handleProps}
          className="text-muted-foreground/70 hover:text-foreground focus-visible:ring-ring/40 -m-1 flex shrink-0 cursor-grab touch-none items-center justify-center rounded p-1 focus-visible:ring-2 focus-visible:outline-none pointer-coarse:m-0 pointer-coarse:size-11"
          aria-label={`Kéo ${lead.name} sang cột khác`}
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
      </div>
      <div className="text-muted-foreground mt-1.5 flex items-center justify-between text-xs">
        <span className="max-w-[55%] truncate">
          {lead.assigneeName ?? "Chưa gán"}
        </span>
        <span className="tabular-nums">
          {lead.value !== null ? formatMoneyCompact(lead.value) : ""}
          {lead.value !== null && " · "}
          {timeAgo(lead.createdAt)}
        </span>
      </div>
      <LeadActivityMeta interaction={lead.interaction} leadId={lead.id} />
    </div>
  );
}

function DraggableCard({
  lead,
  onRecall,
}: {
  lead: BoardLead;
  onRecall?: (id: number) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: lead.id,
  });
  return (
    <li ref={setNodeRef} className={cn(isDragging && "opacity-40")}>
      <BoardCard
        lead={lead}
        handleProps={{ ...attributes, ...listeners }}
        onRecall={onRecall ? () => onRecall(lead.id) : undefined}
      />
    </li>
  );
}

function Column({
  status,
  leads,
  onRecall,
}: {
  status: LeadStatusValue;
  leads: BoardLead[];
  onRecall?: (id: number) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: status,
    // Cột "Lên đơn" KHÔNG nhận thả: trạng thái này do hệ thống tự đặt sau khi đẩy đơn
    // sang Nhanh thành công. Trước đây cột vẫn sáng viền như cột hợp lệ, thả xuống thì thẻ
    // nhảy sang rồi bật ngược lại kèm lỗi — người dùng tưởng phần mềm hỏng.
    disabled: status === "cho_chia" || status === "len_don",
  });
  const meta = STATUS_META[status];
  const total = leads.reduce((s, l) => s + (l.value ?? 0), 0);

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "bg-muted/40 border-border flex min-w-[160px] flex-1 flex-col rounded-lg border",
        isOver && "border-primary bg-primary/5",
      )}
    >
      <div
        className="flex flex-col gap-0.5 rounded-t-lg border-b px-2.5 pt-2 pb-2"
        style={{
          backgroundColor: `color-mix(in oklab, var(${meta.cssVar}) 10%, transparent)`,
          borderBottomColor: `color-mix(in oklab, var(${meta.cssVar}) 28%, transparent)`,
        }}
      >
        <div className="flex items-center gap-1.5">
          <meta.Icon
            className="size-3.5 shrink-0"
            style={{ color: `var(${meta.cssVar})` }}
            aria-hidden
          />
          {/* Nhãn trạng thái hiện ĐỦ (không cắt) — chỉ số đếm nằm cùng dòng */}
          <span className="min-w-0 flex-1 truncate text-sm font-medium">
            {meta.label}
          </span>
          <span
            className="shrink-0 rounded-md px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums"
            style={{
              color: `var(${meta.cssVar})`,
              backgroundColor: `color-mix(in oklab, var(${meta.cssVar}) 16%, transparent)`,
            }}
          >
            {leads.length}
          </span>
        </div>
        {total > 0 && (
          <span className="text-muted-foreground pl-5 font-mono text-[11px] tabular-nums">
            {formatMoneyCompact(total)}
          </span>
        )}
      </div>
      <ul className="flex-1 space-y-2 overflow-y-auto p-2 pt-0.5">
        {leads.map((l) => (
          <DraggableCard key={l.id} lead={l} onRecall={onRecall} />
        ))}
      </ul>
    </div>
  );
}

export function BoardClient({
  leads,
  canRecall = false,
}: {
  leads: BoardLead[];
  telesales: { id: number; displayName: string }[];
  canRecall?: boolean; // QL/admin — thu hồi lẻ về hàng chờ ngay trên card
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [activeId, setActiveId] = useState<number | null>(null);

  function recall(leadId: number) {
    startTransition(async () => {
      const res = await fetch("/api/leads/recall-selected", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: [leadId], toUserId: null }),
      });
      if (res.ok) {
        toast.success("Đã thu hồi về hàng chờ");
        router.refresh();
      } else {
        const d = await res.json().catch(() => null);
        toast.error(loiTiengViet(d?.error, res.status, "Chưa thu hồi được"));
      }
    });
  }
  // Optimistic bằng useState (KHÔNG useOptimistic): giữ thẻ ở cột mới ngay khi thả và
  // KHÔNG revert khi transition kết thúc trước lúc router.refresh() kịp trả RSC mới
  // (useOptimistic revert lúc đó → thẻ "nháy" ngược về cột cũ). Đồng bộ lại với server
  // theo prop `leads` bằng "adjust state during render" (React docs) — KHÔNG setState
  // trong effect (tránh cascading render). leads chỉ đổi tham chiếu sau router.refresh.
  const [boardLeads, setBoardLeads] = useState(leads);
  const [prevLeads, setPrevLeads] = useState(leads);
  if (leads !== prevLeads) {
    setPrevLeads(leads);
    setBoardLeads(leads);
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    // A11y: kéo bằng bàn phím (Space chọn, mũi tên di chuyển, Space thả) — đúng lời
    // hứa aria-label trên nút kéo.
    useSensor(KeyboardSensor),
  );

  function onDragStart(e: DragStartEvent) {
    setActiveId(Number(e.active.id));
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const leadId = Number(e.active.id);
    const target = e.over?.id as LeadStatusValue | undefined;
    const lead = boardLeads.find((l) => l.id === leadId);
    if (!target || !lead || lead.status === target) return;

    const from = lead.status;
    // optimistic: đưa thẻ sang cột đích ngay (giữ nguyên nếu server OK)
    setBoardLeads((cur) =>
      cur.map((l) => (l.id === leadId ? { ...l, status: target } : l)),
    );
    // Kéo thẻ sang cột "Hẹn lại" thì KHÔNG có ô nhập giờ — mà lead `hen_lai` thiếu mốc
    // hẹn là lead rơi khỏi mọi hàng gọi (13 lead thật đã nằm im vì lỗi này). Đặt mặc
    // định +2 GIỜ (tương đối → không phụ thuộc múi giờ máy) rồi báo rõ để QL mở lead
    // chỉnh lại giờ nếu cần. Thà hẹn sai giờ còn hơn mất hẳn khách.
    const henLaiAt =
      target === "hen_lai"
        ? new Date(Date.now() + 2 * 3_600_000).toISOString()
        : undefined;
    startTransition(async () => {
      const res = await fetch(`/api/leads/${leadId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: target, ...(henLaiAt && { henLaiAt }) }),
      });
      if (res.ok) {
        toast.success(
          `${lead.name}: ${STATUS_META[from].label} → ${STATUS_META[target].label}`,
          henLaiAt
            ? { description: "Đã hẹn sau 2 giờ — mở lead để đổi giờ hẹn nếu cần." }
            : undefined,
        );
      } else {
        const data = await res.json().catch(() => null);
        toast.error(
          data?.message ?? loiTiengViet(data?.error, res.status, "Chưa đổi được trạng thái"),
        );
        // PATCH lỗi → trả thẻ về cột cũ
        setBoardLeads((cur) =>
          cur.map((l) => (l.id === leadId ? { ...l, status: from } : l)),
        );
      }
      router.refresh(); // đồng bộ số liệu + trạng thái thật từ server
    });
  }

  const activeLead = boardLeads.find((l) => l.id === activeId);

  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
      <div className="-mx-3 overflow-x-auto px-3 pb-2 md:-mx-6 md:px-6 lg:h-full">
        <div className="flex min-h-[60dvh] min-w-full gap-3 lg:h-full lg:min-h-0">
          {LEAD_STATUSES.map((s) => (
            <Column
              key={s}
              status={s}
              leads={boardLeads.filter((l) => l.status === s)}
              onRecall={canRecall ? recall : undefined}
            />
          ))}
        </div>
      </div>
      <DragOverlay>
        {activeLead ? <BoardCard lead={activeLead} dragging /> : null}
      </DragOverlay>
    </DndContext>
  );
}
