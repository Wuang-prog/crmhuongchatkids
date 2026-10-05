"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, NotebookPen } from "lucide-react";
import { toast } from "sonner";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { loiTiengViet } from "@/lib/loi-api";
import { NoteList } from "@/components/note-thread";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/**
 * VIẾT GHI CHÚ TẠI CHỖ trên thẻ khách được chia (02/10/2026 — chủ: "để sale note chi
 * tiết"). "Ghi nhanh" chỉ có 6 câu mẫu; muốn ghi khách hỏi size gì, hẹn ngày nào… thì
 * trước đây phải mở trang khách. Ô này ghi chữ tự do (tối đa 2000 ký tự, cùng API
 * /notes), bên dưới là toàn bộ lịch sử ghi chú để viết tiếp cho khớp.
 *
 * Đặt NGOÀI <Link> của thẻ (xem chú thích ở note-thread.tsx — lồng trong <a> thì bấm
 * là tải lại cả trang).
 */
export function KhungGhiChu({ leadId, xong }: { leadId: number; xong?: () => void }) {
  const router = useRouter();
  const [noiDung, setNoiDung] = useState("");
  const [pending, startTransition] = useTransition();
  // Đổi key sau khi lưu → NoteList tải lại, thấy ngay dòng vừa ghi.
  const [lan, setLan] = useState(0);

  function luu() {
    const content = noiDung.trim();
    if (!content || pending) return;
    startTransition(async () => {
      try {
        const res = await fetch(`/api/leads/${leadId}/notes`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
        });
        if (res.ok) {
          toast.success("Đã lưu ghi chú");
          setNoiDung("");
          setLan((n) => n + 1);
          router.refresh();
          xong?.();
        } else {
          const d = await res.json().catch(() => null);
          toast.error(d?.message ?? loiTiengViet(d?.error, res.status, "Chưa lưu được"));
        }
      } catch {
        toast.error("Lỗi mạng — thử lại.");
      }
    });
  }

  return (
    <div>
      <div className="space-y-2 border-b p-3">
        <Textarea
          autoFocus
          value={noiDung}
          onChange={(e) => setNoiDung(e.target.value)}
          onKeyDown={(e) => {
            // Ctrl/⌘ + Enter = lưu, Enter thường vẫn xuống dòng để ghi nhiều ý.
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              luu();
            }
          }}
          maxLength={2000}
          rows={4}
          placeholder="Khách hỏi gì, quan tâm sản phẩm nào, hẹn khi nào…"
          className="text-sm"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground text-[11px]">Ctrl + Enter để lưu</span>
          <Button size="sm" onClick={luu} disabled={!noiDung.trim() || pending}>
            {pending && <LoaderCircle className="animate-spin" />}
            Lưu ghi chú
          </Button>
        </div>
      </div>
      <NoteList key={lan} leadId={leadId} />
    </div>
  );
}

export function GhiChuNhanh({
  leadId,
  iconOnly,
  className,
}: {
  leadId: number;
  /** Nút tròn chỉ có biểu tượng — đứng cột phải cạnh nút Gọi. */
  iconOnly?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();

  const trigger = iconOnly ? (
    <Button
      type="button"
      size="icon"
      variant="outline"
      onClick={(e) => e.stopPropagation()}
      aria-label="Viết ghi chú"
      title="Viết ghi chú"
      className={className}
    >
      <NotebookPen />
    </Button>
  ) : (
    <button
      type="button"
      onClick={(e) => e.stopPropagation()}
      aria-label="Viết ghi chú"
      className={cn(
        "border-primary/30 bg-primary/5 text-primary hover:bg-primary/10 inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors pointer-coarse:min-h-11",
        className,
      )}
    >
      <NotebookPen className="size-3.5" />
      Viết ghi chú
    </button>
  );
  const title = "Ghi chú khách";

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto p-0">
          <SheetHeader className="border-b">
            <SheetTitle className="text-base">{title}</SheetTitle>
          </SheetHeader>
          <KhungGhiChu leadId={leadId} xong={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="w-96 p-0">
        <p className="border-b px-3 py-2 text-sm font-medium">{title}</p>
        <KhungGhiChu leadId={leadId} xong={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}
