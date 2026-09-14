"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";

/**
 * MỤC 14 — chia số NGAY tại kết quả tìm kiếm (không phải mở lead rồi mới chia).
 * QL/admin tra SĐT khách → thấy lead → chọn sale trong dropdown là gán xong.
 * Dùng lại API /api/leads/assign (đã có kiểm quyền + ghi activity).
 */
export function AssignInline({
  leadId,
  assignedTo,
  staff,
}: {
  leadId: number;
  assignedTo: number | null;
  staff: { id: number; displayName: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(assignedTo ? String(assignedTo) : "");

  if (staff.length === 0) return null;

  function assign(next: string) {
    const s = staff.find((x) => String(x.id) === next);
    if (!s) return;
    setValue(next);
    startTransition(async () => {
      const res = await fetch("/api/leads/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: [leadId], telesaleId: s.id }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        toast.success(`Đã chia cho ${s.displayName}`);
        router.refresh();
      } else {
        toast.error(loiTiengViet(data?.error, res.status, "Chưa chia được"));
        setValue(assignedTo ? String(assignedTo) : "");
      }
    });
  }

  return (
    <div className="flex items-center gap-1.5">
      {pending ? (
        <LoaderCircle className="text-muted-foreground size-3.5 animate-spin" />
      ) : (
        <UserRoundPlus className="text-muted-foreground size-3.5" aria-hidden />
      )}
      <select
        value={value}
        disabled={pending}
        onChange={(e) => assign(e.target.value)}
        aria-label="Chia cho nhân sự"
        className="border-input bg-background h-8 min-w-0 flex-1 truncate rounded-md border px-1.5 text-xs disabled:opacity-60 pointer-coarse:min-h-11"
      >
        <option value="">Chia cho…</option>
        {staff.map((s) => (
          <option key={s.id} value={s.id}>
            {s.displayName}
          </option>
        ))}
      </select>
    </div>
  );
}
