"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { danhDauSpam } from "./actions";

/** Nút "Spam" (loại khỏi danh sách chờ + thông báo) / "Khôi phục". */
export function NutSpam({ id, spam }: { id: number; spam: boolean }) {
  const [dang, start] = useTransition();
  return (
    <button
      type="button"
      disabled={dang}
      onClick={() =>
        start(async () => {
          if (spam && !confirm("Loại khách này (spam, không quan tâm sản phẩm)? Sẽ không hiện ở Khách đang chờ và không báo tin nhắn của khách này nữa.")) return;
          const r = await danhDauSpam(id, spam);
          if (r.ok) toast.success(spam ? "Đã loại khách spam" : "Đã khôi phục");
          else toast.error(r.error);
        })
      }
      className="border-border text-muted-foreground hover:bg-muted shrink-0 rounded-md border px-2.5 py-1 text-xs font-medium disabled:opacity-50 pointer-coarse:min-h-11"
    >
      {spam ? "Spam — loại" : "Khôi phục"}
    </button>
  );
}
