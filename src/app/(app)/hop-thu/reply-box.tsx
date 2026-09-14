"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Ô trả lời khách — gửi qua page, Ctrl/⌘+Enter để gửi nhanh. */
export function ReplyBox({ conversationId }: { conversationId: number }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [dangGui, setDangGui] = useState(false);

  async function gui() {
    const t = text.trim();
    if (!t) return;
    setDangGui(true);
    try {
      const res = await fetch("/api/fb/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, text: t }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        const loi = String(d?.error ?? res.status);
        toast.error(
          loi === "qua_24h"
            ? "Ngoài cửa sổ 24 giờ — Facebook không cho gửi tin thường. Chờ khách nhắn lại trước."
            : `Không gửi được: ${loi}`,
          { duration: 7000 },
        );
        return;
      }
      setText("");
      router.refresh();
    } catch {
      toast.error("Lỗi mạng khi gửi.");
    } finally {
      setDangGui(false);
    }
  }

  return (
    <div className="border-border flex gap-2 border-t p-2">
      <textarea
        aria-label="Nội dung trả lời khách"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void gui();
          }
        }}
        rows={2}
        placeholder="Nhập trả lời… (Ctrl+Enter để gửi)"
        className="border-border bg-background flex-1 resize-none rounded-md border p-2 text-base md:text-sm"
      />
      <Button onClick={gui} disabled={dangGui} className="self-end">
        {dangGui ? "Đang gửi…" : "Gửi"}
      </Button>
    </div>
  );
}
