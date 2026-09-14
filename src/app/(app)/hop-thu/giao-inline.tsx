"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, UserRound } from "lucide-react";
import { toast } from "sonner";
import { giaoHoiThoai } from "./giao-hoi-thoai-action";

/**
 * Chọn người phụ trách một hội thoại, ngay trên khung tin nhắn.
 *
 * Quản lý thấy đủ danh sách; nhân viên chỉ thấy "Tôi nhận" / "Bỏ" — vì máy chủ cũng chỉ
 * cho họ làm đúng hai việc đó (xem giao-hoi-thoai-action.ts).
 */
export function GiaoInline({
  conversationId,
  assignedTo,
  staff,
  laQuanLy,
  toiLaAi,
}: {
  conversationId: number;
  assignedTo: number | null;
  staff: { id: number; displayName: string }[];
  laQuanLy: boolean;
  toiLaAi: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(assignedTo ? String(assignedTo) : "");

  function giao(next: string) {
    setValue(next);
    startTransition(async () => {
      const res = await giaoHoiThoai({
        conversationId,
        userId: next ? Number(next) : null,
      });
      if (res.ok) {
        toast.success(res.ten ? `Đã giao cho ${res.ten}` : "Đã bỏ người phụ trách");
        router.refresh();
      } else {
        toast.error(res.error);
        setValue(assignedTo ? String(assignedTo) : "");
      }
    });
  }

  if (!laQuanLy) {
    const cuaToi = assignedTo === toiLaAi;
    // Người khác đang giữ: chỉ cho biết, không cho giành.
    if (assignedTo != null && !cuaToi) {
      return (
        <span className="text-muted-foreground flex items-center gap-1 text-xs">
          <UserRound className="size-3.5" aria-hidden />
          {staff.find((s) => s.id === assignedTo)?.displayName ?? "người khác"}
        </span>
      );
    }
    return (
      <button
        type="button"
        disabled={pending}
        onClick={() => giao(cuaToi ? "" : String(toiLaAi))}
        className={
          "flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium disabled:opacity-60 " +
          (cuaToi
            ? "border-primary bg-primary/10 text-primary"
            : "border-border text-muted-foreground hover:bg-muted/50")
        }
      >
        {pending ? (
          <LoaderCircle className="size-3.5 animate-spin" />
        ) : (
          <UserRound className="size-3.5" aria-hidden />
        )}
        {cuaToi ? "Tôi đang giữ · bỏ" : "Tôi nhận"}
      </button>
    );
  }

  return (
    <span className="flex items-center gap-1">
      {pending ? (
        <LoaderCircle className="text-muted-foreground size-3.5 animate-spin" />
      ) : (
        <UserRound className="text-muted-foreground size-3.5" aria-hidden />
      )}
      <select
        value={value}
        disabled={pending}
        onChange={(e) => giao(e.target.value)}
        aria-label="Giao hội thoại cho"
        className="border-input bg-background h-7 max-w-36 rounded-md border px-1 text-xs disabled:opacity-60"
      >
        <option value="">chưa giao ai…</option>
        {staff.map((s) => (
          <option key={s.id} value={s.id}>
            {s.displayName}
          </option>
        ))}
      </select>
    </span>
  );
}
