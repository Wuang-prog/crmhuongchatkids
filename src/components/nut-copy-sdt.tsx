"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/**
 * COPY NHANH SỐ ĐIỆN THOẠI (clone từ CRM Phạm Mộc Trang 15/10/2026, dòng việc ở Việc cần làm hôm nay). CSKH
 * dán số sang Zalo / Pancake / sheet. Thường nằm TRONG một dòng bấm được (<button>/<Link>) nên
 * dùng <span role="button"> — không lồng nút trong nút — và chặn sự kiện để bấm copy không
 * mở chi tiết khách.
 */
export function NutCopySdt({ sdt, className }: { sdt: string; className?: string }) {
  const [daCopy, setDaCopy] = useState(false);
  async function copy(e: React.SyntheticEvent) {
    e.preventDefault();
    e.stopPropagation();
    const so = sdt.replace(/\s+/g, "");
    try {
      await navigator.clipboard.writeText(so);
    } catch {
      // Trình duyệt chặn clipboard API (http, webview cũ) → cách cổ điển.
      const t = document.createElement("textarea");
      t.value = so;
      document.body.appendChild(t);
      t.select();
      const ok = document.execCommand("copy");
      t.remove();
      if (!ok) {
        toast.error("Không copy được — bôi đen số rồi copy tay.");
        return;
      }
    }
    setDaCopy(true);
    toast.success(`Đã copy ${so}`);
    setTimeout(() => setDaCopy(false), 1500);
  }
  return (
    <span
      role="button"
      tabIndex={0}
      onClick={copy}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && copy(e)}
      title={`Copy số ${sdt}`}
      aria-label={`Copy số điện thoại ${sdt}`}
      className={cn(
        "text-muted-foreground hover:text-primary hover:bg-primary/10 focus-visible:ring-ring/40 inline-flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:size-9",
        daCopy && "text-emerald-600",
        className,
      )}
    >
      {daCopy ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
    </span>
  );
}
