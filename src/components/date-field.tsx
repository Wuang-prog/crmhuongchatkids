"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime } from "@/lib/format";

/**
 * Ô chọn ngày DÙNG CHUNG toàn app — hiển thị dd/mm/yyyy (VN) mọi trình duyệt/locale.
 *
 * Cách hoạt động (KHÔNG tự parse ngày, KHÔNG đụng timezone):
 *  - Vẫn dùng <input type="date"|"datetime-local"> gốc → GIỮ value ISO chuẩn
 *    (yyyy-mm-dd) và mở LỊCH NATIVE khi bấm (mobile không phải gõ tay).
 *  - Ẩn phần chữ locale của input (text trong suốt) rồi phủ 1 lớp hiển thị dd/mm/yyyy
 *    render bằng formatDate/formatDateTime CÓ SẴN (giờ VN) — không sinh logic ngày mới.
 *  - Biểu tượng lịch (calendar picker) vẫn hiện + bấm được.
 *
 * Form GET: đặt `name` → submit value ISO như cũ (server không đổi).
 * Controlled: truyền value + onChange (nhận chuỗi ISO). Uncontrolled: defaultValue.
 */
export function DateField({
  name,
  id,
  value,
  defaultValue,
  onChange,
  type = "date",
  className,
  min,
  max,
  required,
}: {
  name?: string;
  id?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (v: string) => void;
  type?: "date" | "datetime-local";
  className?: string;
  min?: string;
  max?: string;
  required?: boolean;
}) {
  const [inner, setInner] = useState(defaultValue ?? "");
  const controlled = value !== undefined;
  const iso = (controlled ? value : inner) ?? "";
  const display = iso
    ? type === "date"
      ? formatDate(iso)
      : formatDateTime(iso)
    : "";
  const placeholder = type === "date" ? "dd/mm/yyyy" : "dd/mm/yyyy --:--";

  return (
    <div className={cn("relative", className)}>
      <input
        id={id}
        type={type}
        name={name}
        value={iso}
        min={min}
        max={max}
        required={required}
        onChange={(e) => {
          if (!controlled) setInner(e.target.value);
          onChange?.(e.target.value);
        }}
        className={cn(
          "border-input bg-card h-9 w-full rounded-lg border px-3 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors pointer-coarse:h-11",
          "hover:border-foreground/20 focus-visible:border-ring focus-visible:ring-ring/30 focus-visible:ring-3",
          // Ẩn chữ locale của native input nhưng GIỮ biểu tượng lịch bấm được.
          // 03/09/2026 — SỬA: trước đây để [color-scheme:dark] kèm chú thích "app 1 chế độ
          // TỐI", sót lại từ thời nền tối. App đã chốt CHỈ NỀN SÁNG (tokens.css) nên
          // Chrome/Edge vẽ biểu tượng lịch màu SÁNG trên nền input gần trắng → gần như
          // vô hình, người dùng không biết bấm vào đâu để mở lịch.
          "text-transparent [color-scheme:light]",
          "[&::-webkit-datetime-edit]:opacity-0",
          "[&::-webkit-calendar-picker-indicator]:opacity-100 [&::-webkit-calendar-picker-indicator]:cursor-pointer",
        )}
      />
      <span className="pointer-events-none absolute inset-y-0 left-3 right-9 flex items-center truncate text-sm">
        {display || <span className="text-muted-foreground">{placeholder}</span>}
      </span>
    </div>
  );
}
