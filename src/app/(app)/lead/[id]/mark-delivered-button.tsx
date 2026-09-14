"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, LoaderCircle, Truck } from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";

/**
 * MỤC 11 — admin/ql đánh dấu lead ĐÃ GIAO thủ công (giao rồi mà chưa thu COD). Set
 * delivered_at → lead đủ điều kiện vào hàng chờ resale. Đã giao rồi thì hiện mốc + nút bỏ.
 */
export function MarkDeliveredButton({
  leadId,
  deliveredAt,
}: {
  leadId: number;
  deliveredAt: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function mark(delivered: boolean) {
    startTransition(async () => {
      const res = await fetch(`/api/leads/${leadId}/delivered`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ delivered }),
      });
      if (res.ok) {
        toast.success(delivered ? "Đã đánh dấu đã giao" : "Đã bỏ đánh dấu đã giao");
        router.refresh();
      } else {
        const d = await res.json().catch(() => null);
        toast.error(loiTiengViet(d?.error, res.status, "Chưa đánh dấu được"));
      }
    });
  }

  if (deliveredAt) {
    return (
      <span className="text-status-chot inline-flex items-center gap-1.5 text-sm">
        <CheckCircle2 className="size-4 shrink-0" aria-hidden />
        Đã giao: {formatDate(deliveredAt)}
        <button
          type="button"
          onClick={() => mark(false)}
          disabled={pending}
          className="text-muted-foreground focus-visible:ring-ring/40 ml-1 rounded text-xs underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:outline-none"
        >
          bỏ
        </button>
      </span>
    );
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => mark(true)}
      disabled={pending}
      className="pointer-coarse:min-h-11"
    >
      {pending ? <LoaderCircle className="animate-spin" /> : <Truck />}
      Đánh dấu đã giao
    </Button>
  );
}
