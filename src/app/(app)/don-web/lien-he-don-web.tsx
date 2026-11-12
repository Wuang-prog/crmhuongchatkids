"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, LoaderCircle, PhoneMissed, PhoneOff, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { KQ_LIEN_HE, nhanLienHe, type KqLienHe, type LienHeDonWeb } from "@/lib/don-web-thuan";
import { ghiLienHeDonWeb } from "./actions";

const NUT: { kq: KqLienHe; Icon: typeof PhoneMissed; mau: string }[] = [
  { kq: "knm", Icon: PhoneMissed, mau: "hover:border-amber-500/60 hover:bg-amber-500/10" },
  { kq: "thue_bao", Icon: PhoneOff, mau: "hover:border-orange-500/60 hover:bg-orange-500/10" },
  { kq: "xac_nhan", Icon: CircleCheck, mau: "hover:border-emerald-500/60 hover:bg-emerald-500/10" },
];

export const mauLienHe = (kq: KqLienHe) =>
  kq === "xac_nhan"
    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
    : kq === "knm"
      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
      : "bg-orange-500/15 text-orange-700 dark:text-orange-300";

/**
 * GHI KẾT QUẢ GỌI ĐƠN WEB (12/11/2026): một chạm KNM / Thuê bao / Xác nhận. Bấm KNM nữa = "KNM lần 2".
 * "Bỏ ghi" gỡ lần gần nhất (bấm nhầm). Lọc "Chưa phản hồi" ở đầu trang = lần ghi gần nhất là KNM / Thuê bao.
 */
export function LienHeDonWeb({ leadId, ma, lienHe }: { leadId: number; ma: string; lienHe: LienHeDonWeb | null }) {
  const router = useRouter();
  const [dang, start] = useTransition();
  const ghi = (kq: KqLienHe | null) =>
    start(async () => {
      const r = await ghiLienHeDonWeb(leadId, kq);
      if (!r.ok) return void toast.error(r.loi);
      toast.success(kq ? `${ma}: ${KQ_LIEN_HE[kq]}` : `${ma}: đã bỏ lần ghi gần nhất`);
      router.refresh();
    });
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {NUT.map(({ kq, Icon, mau }) => (
        <button
          key={kq}
          type="button"
          disabled={dang}
          onClick={() => ghi(kq)}
          className={cn("inline-flex h-7 items-center gap-1 rounded-md border px-2 font-medium disabled:opacity-50 pointer-coarse:h-9", mau)}
        >
          <Icon className="size-3.5" /> {KQ_LIEN_HE[kq]}
        </button>
      ))}
      {dang && <LoaderCircle className="text-muted-foreground size-3.5 animate-spin" />}
      {lienHe && !dang && (
        <button type="button" onClick={() => ghi(null)} className="text-muted-foreground hover:text-foreground inline-flex h-7 items-center gap-1 px-1 pointer-coarse:h-9" title={`Bỏ "${nhanLienHe(lienHe)}"`}>
          <Undo2 className="size-3.5" /> Bỏ ghi
        </button>
      )}
    </div>
  );
}
