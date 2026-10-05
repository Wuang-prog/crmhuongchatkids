"use client";

import { useEffect, useState } from "react";
import { History, LoaderCircle, MessageSquareText, PhoneCall } from "lucide-react";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { formatDateTime } from "@/lib/format";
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
import { ScrollArea } from "@/components/ui/scroll-area";

type Note = {
  id: number;
  type: string;
  content: string;
  userName: string;
  createdAt: string;
};

// Dùng lại ở ô ghi chú nhanh (components/ghi-chu-nhanh.tsx — D0, 05/10/2026).
export function NoteList({ leadId }: { leadId: number }) {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/leads/${leadId}/notes`)
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        if (d.ok) setNotes(d.notes);
        else setError(true);
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [leadId]);

  if (error)
    return (
      <p className="text-muted-foreground p-4 text-sm">Không tải được ghi chú.</p>
    );
  if (notes === null)
    return (
      <div className="text-muted-foreground flex items-center gap-2 p-4 text-sm">
        <LoaderCircle className="size-4 animate-spin" /> Đang tải ghi chú…
      </div>
    );
  if (notes.length === 0)
    return (
      <p className="text-muted-foreground p-4 text-sm">
        Chưa có ghi chú nào cho lead này.
      </p>
    );

  return (
    <ScrollArea className="max-h-[60vh] md:max-h-80">
      <ol className="divide-border divide-y">
        {notes.map((n) => {
          const isCall = n.type === "goi";
          return (
            <li key={n.id} className="px-3 py-2.5">
              <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
                <span className="text-foreground font-medium">{n.userName}</span>
                {isCall && (
                  <span className="text-status-dang-goi inline-flex items-center gap-1 font-medium">
                    <PhoneCall className="size-3" aria-hidden />
                    đã gọi
                  </span>
                )}
                {n.type === "cham_soc" && (
                  <span className="text-accent-warm">chăm sóc</span>
                )}
                <span>{formatDateTime(n.createdAt)}</span>
              </div>
              {/* Bấm gọi tự sinh content "Bấm gọi <sđt>" — chỉ hiện khi có ghi chú kèm */}
              {!isCall && n.content && (
                <p className="mt-0.5 text-sm break-words whitespace-pre-wrap">
                  {n.content}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </ScrollArea>
  );
}

/**
 * Dòng note/gọi trên card → bấm mở TOÀN BỘ lịch sử ghi chú + lần gọi (theo thời gian,
 * người ghi). Có note → hiện preview note; chỉ có gọi (chưa note) → hiện "Xem lịch sử".
 * Desktop = popover; mobile = bottom sheet. Không rời trang.
 */
export function NoteThread({
  leadId,
  preview,
}: {
  leadId: number;
  preview: string | null;
}) {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();

  // Chặn nổi bọt cho trường hợp component nằm trong <label> hoặc vùng có onClick.
  //
  // ⚠️ ĐỪNG dựa vào đây để chống thẻ <a> bọc ngoài — đã thử sáng 03/09 và SAI:
  // stopPropagation không huỷ hành vi mặc định của <a> (chỉ preventDefault mới huỷ), mà
  // lại chặn luôn onClick nội bộ của next/link → trình duyệt TẢI LẠI CẢ TRANG thay vì
  // chuyển trang mềm. Cách đúng là đặt component NGOÀI <Link> (xem my/page.tsx,
  // leads-table.tsx). Cũng đừng đổi thành preventDefault: Radix có checkForDefaultPrevented
  // nên panel sẽ thôi không mở nữa.
  const chanNoiBot = (e: React.MouseEvent) => e.stopPropagation();

  const trigger = preview ? (
    <button
      type="button"
      onClick={chanNoiBot}
      className="text-muted-foreground hover:text-foreground group flex w-full items-start gap-1 text-left text-xs italic transition-colors pointer-coarse:min-h-11"
      aria-label="Xem toàn bộ ghi chú & lần gọi"
    >
      <MessageSquareText className="mt-0.5 size-3 shrink-0 not-italic" aria-hidden />
      <span className="line-clamp-1 group-hover:underline">“{preview}”</span>
    </button>
  ) : (
    <button
      type="button"
      onClick={chanNoiBot}
      className="text-muted-foreground hover:text-foreground group flex items-center gap-1 text-left text-xs transition-colors pointer-coarse:min-h-11"
      aria-label="Xem lịch sử gọi & ghi chú"
    >
      <History className="size-3 shrink-0" aria-hidden />
      <span className="group-hover:underline">Xem lịch sử</span>
    </button>
  );

  const title = "Ghi chú & lần gọi";

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent side="bottom" className="max-h-[80vh] p-0">
          <SheetHeader className="border-b">
            <SheetTitle className="text-base">{title}</SheetTitle>
          </SheetHeader>
          <NoteList leadId={leadId} />
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <p className="border-b px-3 py-2 text-sm font-medium">{title}</p>
        <NoteList leadId={leadId} />
      </PopoverContent>
    </Popover>
  );
}
