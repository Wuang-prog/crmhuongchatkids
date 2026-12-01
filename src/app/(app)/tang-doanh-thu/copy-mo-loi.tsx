"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Copy câu mở lời SIMI gợi ý để dán sang Zalo / Messenger (nhân viên sửa rồi gửi). */
export function CopyMoLoi({ text }: { text: string }) {
  const [xong, setXong] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement("textarea");
      t.value = text;
      document.body.appendChild(t);
      t.select();
      const ok = document.execCommand("copy");
      t.remove();
      if (!ok) {
        toast.error("Không copy được — bôi đen câu rồi copy tay.");
        return;
      }
    }
    setXong(true);
    toast.success("Đã copy câu mở lời");
    setTimeout(() => setXong(false), 1500);
  }
  return (
    <Button type="button" size="sm" variant="outline" onClick={copy} className="pointer-coarse:h-11">
      {xong ? <Check /> : <Copy />}
      Copy câu mở lời
    </Button>
  );
}
