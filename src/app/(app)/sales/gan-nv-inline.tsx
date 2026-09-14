"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { ganNvNhanh } from "./gan-nv-action";

/**
 * Gán một cái tên bên Nhanh vào tài khoản CRM, ngay trên bảng doanh số.
 *
 * Không tự đoán bằng cách khớp tên: công ty có hai người tên Hằng, ghép nhầm là sai
 * tiền của người khác. Quản lý chọn tay một lần, hệ thống nhớ mãi.
 */
export function GanNvInline({
  projectId,
  tenNhanh,
  daGan,
  staff,
}: {
  projectId: number;
  tenNhanh: string;
  /** Đang ứng với tài khoản nào (nếu đã gán). */
  daGan: number | null;
  staff: { id: number; displayName: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(daGan ? String(daGan) : "");

  if (staff.length === 0) return null;

  function gan(next: string) {
    setValue(next);
    startTransition(async () => {
      const res = await ganNvNhanh({
        projectId,
        tenNhanh,
        userId: next ? Number(next) : null,
      });
      if (res.ok) {
        toast.success(
          next
            ? `Đã gán "${res.ten}"${res.ganBu > 0 ? ` · nhận về ${res.ganBu} đơn cũ` : " · chưa có đơn cũ nào để gán"}`
            : `Đã gỡ "${res.ten}"${res.ganBu > 0 ? ` · trả lại ${res.ganBu} đơn` : ""}`,
        );
        router.refresh();
      } else {
        toast.error(res.error);
        setValue(daGan ? String(daGan) : "");
      }
    });
  }

  return (
    <span className="ml-2 inline-flex items-center gap-1 align-middle">
      {pending ? (
        <LoaderCircle className="text-muted-foreground size-3.5 animate-spin" />
      ) : (
        <UserPlus className="text-muted-foreground size-3.5" aria-hidden />
      )}
      <select
        value={value}
        disabled={pending}
        onChange={(e) => gan(e.target.value)}
        aria-label={`Gán "${tenNhanh}" vào tài khoản CRM`}
        title={`"${tenNhanh}" là ai trong CRM?`}
        className="border-input bg-background h-7 max-w-40 rounded-md border px-1 text-[11px] font-normal disabled:opacity-60"
      >
        <option value="">gán vào tài khoản…</option>
        {staff.map((s) => (
          <option key={s.id} value={s.id}>
            {s.displayName}
          </option>
        ))}
      </select>
    </span>
  );
}
