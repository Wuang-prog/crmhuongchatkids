"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Copy chi tiết một đơn web (văn bản dựng sẵn ở `vanBanCopyDonWeb`) để dán sang Zalo / sheet. */
export function NutCopyDon({ noiDung }: { noiDung: string }) {
  const [daCopy, setDaCopy] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(noiDung);
    } catch {
      // Trình duyệt chặn clipboard API (webview cũ) → cách cổ điển.
      const t = document.createElement("textarea");
      t.value = noiDung;
      document.body.appendChild(t);
      t.select();
      const ok = document.execCommand("copy");
      t.remove();
      if (!ok) {
        toast.error("Không copy được — thử lại trên trình duyệt khác.");
        return;
      }
    }
    setDaCopy(true);
    toast.success("Đã copy chi tiết đơn");
    setTimeout(() => setDaCopy(false), 1500);
  }
  return (
    <Button type="button" variant="outline" size="sm" onClick={copy} className="h-7 px-2 pointer-coarse:h-9" title="Copy STT đơn, tên, SĐT, nội dung đơn, tổng thu">
      {daCopy ? <Check className="size-3.5 text-emerald-600" aria-hidden /> : <Copy className="size-3.5" aria-hidden />} Copy đơn
    </Button>
  );
}
