"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/**
 * Nút SAO ưu tiên — gắn/bỏ "lead nóng". Optimistic: đổi màu ngay, rollback nếu API lỗi.
 * Nằm trong thẻ có <Link> bọc ngoài nên chặn nổi bọt để bấm sao không mở lead.
 */
export function StarButton({
  leadId,
  starred: initial,
  className,
}: {
  leadId: number;
  starred: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [starred, setStarred] = useState(initial);
  const [pending, startTransition] = useTransition();

  function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const next = !starred;
    setStarred(next);
    startTransition(async () => {
      try {
        const res = await fetch(`/api/leads/${leadId}/star`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ starred: next }),
        });
        if (!res.ok) throw new Error();
        router.refresh();
      } catch {
        setStarred(!next); // rollback
        toast.error("Không lưu được đánh dấu.");
      }
    });
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={starred}
      aria-label={starred ? "Bỏ ưu tiên" : "Đánh dấu ưu tiên"}
      title={starred ? "Bỏ ưu tiên" : "Đánh dấu ưu tiên"}
      className={cn(
        "focus-visible:ring-ring/40 inline-flex items-center justify-center rounded-md p-1 transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11 pointer-coarse:min-w-11",
        starred
          ? "text-amber-500 hover:text-amber-600"
          : "text-muted-foreground/40 hover:text-amber-500",
        className,
      )}
    >
      <Star className={cn("size-4", starred && "fill-current")} />
    </button>
  );
}
