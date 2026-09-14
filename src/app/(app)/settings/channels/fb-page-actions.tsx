"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";

/** Nút GỠ một page khỏi job — dùng khi nối nhầm cả page dự án khác vào. */
export function FbPageRemove({ id, ten }: { id: number; ten: string }) {
  const router = useRouter();
  const [dangGo, setDangGo] = useState(false);

  async function go() {
    // NÓI ĐÚNG HẬU QUẢ (03/09/2026). Gỡ page KHÔNG chỉ là ngắt kết nối: route
    // /api/fb/disconnect xoá luôn toàn bộ hội thoại + tin nhắn đã kéo về của page đó,
    // không khôi phục được. Câu hỏi cũ ("Gỡ page X khỏi job này?") nghe như thao tác nhẹ
    // có thể nối lại — người bấm không hề biết mình đang xoá sạch lịch sử chat với khách.
    if (
      !window.confirm(
        `Gỡ page "${ten}" khỏi job này?\n\n` +
          "TOÀN BỘ hội thoại và tin nhắn đã kéo về của page này sẽ bị XOÁ VĨNH VIỄN, " +
          "không khôi phục được. Nối lại page sau đó cũng chỉ kéo về tin mới.",
      )
    )
      return;
    setDangGo(true);
    try {
      const res = await fetch("/api/fb/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        toast.error(loiTiengViet(d?.error, res.status, "Chưa gỡ được"));
        return;
      }
      toast.success(`Đã gỡ ${ten}`);
      router.refresh();
    } catch {
      toast.error("Lỗi mạng khi gỡ.");
    } finally {
      setDangGo(false);
    }
  }

  return (
    <button
      onClick={go}
      disabled={dangGo}
      title="Gỡ page khỏi job"
      className="text-muted-foreground hover:text-destructive rounded p-1 transition-colors disabled:opacity-50"
      aria-label={`Gỡ ${ten}`}
    >
      <X className="size-4" />
    </button>
  );
}
