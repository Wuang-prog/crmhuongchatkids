"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { khachKhongMua } from "./actions";

export function NutKhongMua({ id }: { id: number }) {
  const [dang, start] = useTransition();
  return (
    <button
      type="button"
      disabled={dang}
      onClick={() =>
        start(async () => {
          if (!confirm("Khách chưa mua / đổi ý? Lượt này sẽ không tính là chậm lên đơn.")) return;
          const r = await khachKhongMua(id);
          if (r.ok) toast.success("Đã ghi: khách không mua");
          else toast.error(r.error);
        })
      }
      className="border-border text-muted-foreground hover:bg-muted rounded-md border px-2.5 py-1 text-xs font-medium disabled:opacity-50 pointer-coarse:min-h-11"
    >
      Khách không mua
    </button>
  );
}
