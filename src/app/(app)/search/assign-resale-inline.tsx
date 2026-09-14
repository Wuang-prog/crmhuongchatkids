"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HeartHandshake, LoaderCircle } from "lucide-react";
import { toast } from "sonner";

/**
 * Chia CHĂM SÓC (resale) ngay tại kết quả tìm — song song với AssignInline (chia sale).
 * Sếp tra SĐT khách đã chốt → giao thẳng cho nhân sự resale, không phải mở lead.
 * Dùng lại API /api/leads/assign-resale (đã kiểm quyền + chỉ nhận lead đã chốt/giao).
 */
export function AssignResaleInline({
  leadId,
  resaleUserId,
  staff,
  daChot = true,
}: {
  leadId: number;
  resaleUserId: number | null;
  staff: { id: number; displayName: string }[];
  /** Lead đã chốt/lên đơn chưa. Chưa thì đây là lệnh MỞ TAY của QL — xem route API. */
  daChot?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(resaleUserId ? String(resaleUserId) : "");

  if (staff.length === 0) return null;

  function assign(next: string) {
    const s = staff.find((x) => String(x.id) === next);
    if (!s) return;
    setValue(next);
    startTransition(async () => {
      const res = await fetch("/api/leads/assign-resale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadIds: [leadId],
          resaleUserId: s.id,
          // Lead chưa chốt: nói thẳng với máy chủ là QL cố ý giao, để nó ghi nhật ký
          // đúng loại thay vì từ chối.
          ...(daChot ? {} : { moKhoaChuaChot: true }),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        toast.success(
          daChot
            ? `Đã giao chăm sóc cho ${s.displayName}`
            : `Đã giao cho ${s.displayName} (lead chưa chốt — đã ghi nhật ký)`,
        );
        router.refresh();
      } else {
        const raw = String(data?.error ?? res.status);
        // Lỗi hay gặp: lead chưa giao hàng → chưa đủ điều kiện vào tay resale.
        const msg = raw.startsWith("leads_not_delivered")
          ? "Lead chưa giao hàng nên chưa giao chăm sóc được."
          : raw.startsWith("leads_not_closed")
            ? "Chỉ giao chăm sóc cho lead đã chốt / lên đơn."
            : `Giao chăm sóc thất bại (${raw})`;
        toast.error(msg);
        setValue(resaleUserId ? String(resaleUserId) : "");
      }
    });
  }

  return (
    <div className="flex items-center gap-1.5">
      {pending ? (
        <LoaderCircle className="text-muted-foreground size-3.5 animate-spin" />
      ) : (
        <HeartHandshake className="text-status-len-don size-3.5" aria-hidden />
      )}
      <select
        value={value}
        disabled={pending}
        onChange={(e) => assign(e.target.value)}
        aria-label="Giao chăm sóc cho resale"
        className="border-input bg-background h-8 min-w-0 flex-1 truncate rounded-md border px-1.5 text-xs disabled:opacity-60 pointer-coarse:min-h-11"
      >
        <option value="">
          {daChot ? "Giao chăm sóc…" : "Giao CSKH (chưa chốt)…"}
        </option>
        {staff.map((s) => (
          <option key={s.id} value={s.id}>
            {s.displayName}
          </option>
        ))}
      </select>
    </div>
  );
}
