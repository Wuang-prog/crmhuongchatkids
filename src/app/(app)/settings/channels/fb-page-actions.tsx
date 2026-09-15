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
    // 15/09/2026: gỡ = NGẮT KẾT NỐI, giữ nguyên lịch sử (bản cũ xoá sạch → sự cố mất
    // 69.399 hội thoại sáng 15/09, đã khôi phục). Câu hỏi nói đúng việc sẽ xảy ra.
    if (
      !window.confirm(
        `Ngắt kết nối page "${ten}" khỏi job này?\n\n` +
          "Hội thoại và tin nhắn đã kéo về VẪN ĐƯỢC GIỮ trong CRM. CRM chỉ ngừng kéo tin " +
          "mới và ẩn page khỏi Hộp thư. Nối lại page là mọi thứ về nguyên chỗ.",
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
      toast.success(`Đã ngắt kết nối ${ten} — lịch sử vẫn giữ`);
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
      title="Ngắt kết nối page (giữ lịch sử)"
      className="text-muted-foreground hover:text-destructive rounded p-1 transition-colors disabled:opacity-50"
      aria-label={`Ngắt kết nối ${ten}`}
    >
      <X className="size-4" />
    </button>
  );
}
