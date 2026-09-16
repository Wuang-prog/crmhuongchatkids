"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Tag } from "lucide-react";
import { toast } from "sonner";
import { NHAN_SAN } from "@/lib/nhan-khach";
import { cn } from "@/lib/utils";
import { datTheLead } from "./the-actions";

/**
 * Thẻ trên lead — bấm là dán/gỡ, cùng bộ nhãn với hộp thư.
 *
 * Cập nhật lạc quan: đổi ngay trên màn, máy chủ trả lỗi thì trả lại như cũ. Sale đang
 * nghe điện thoại không chờ được một vòng khứ hồi cho mỗi cái thẻ.
 */
export function LeadTags({
  leadId,
  nhan,
  coQuyen,
}: {
  leadId: number;
  nhan: string[];
  coQuyen: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [hienTai, setHienTai] = useState<string[]>(nhan);

  function bat(t: string) {
    const truoc = hienTai;
    const sau = truoc.includes(t) ? truoc.filter((x) => x !== t) : [...truoc, t];
    setHienTai(sau);
    startTransition(async () => {
      const r = await datTheLead({ leadId, nhan: sau });
      if (!r.ok) {
        setHienTai(truoc);
        toast.error(r.error);
        return;
      }
      router.refresh();
    });
  }

  // Thẻ tự do (nhập từ chỗ khác / Pancake) không nằm trong bộ sẵn vẫn phải hiện ra.
  const ngoaiBo = hienTai.filter((t) => !(NHAN_SAN as readonly string[]).includes(t));

  return (
    <div className="hc-panel p-3">
      <p className="text-muted-foreground mb-2 flex items-center gap-1.5 text-[11px] font-medium tracking-wide uppercase">
        <Tag className="size-3.5" aria-hidden />
        Thẻ
        {pending && <LoaderCircle className="size-3 animate-spin" aria-hidden />}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {[...NHAN_SAN, ...ngoaiBo].map((t) => {
          const on = hienTai.includes(t);
          return (
            <button
              key={t}
              type="button"
              disabled={!coQuyen || pending}
              onClick={() => bat(t)}
              aria-pressed={on}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-default",
                on
                  ? "border-primary bg-primary text-primary-foreground shadow-[0_8px_22px_-16px_oklch(0.45_0.17_258/0.65)]"
                  : "border-border bg-card text-muted-foreground hover:border-primary/35 hover:bg-primary/6 hover:text-primary disabled:opacity-60",
              )}
            >
              {t}
            </button>
          );
        })}
      </div>
    </div>
  );
}
