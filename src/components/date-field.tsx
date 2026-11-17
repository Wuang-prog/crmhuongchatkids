"use client";

import { useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/format";
import { dinhDangGo, goTuIso, isoTuGo } from "@/lib/ngay-go";

/**
 * Ô chọn ngày DÙNG CHUNG toàn app — dd/mm/yyyy (VN) mọi trình duyệt / ngôn ngữ máy.
 *
 * 07/10/2026 — VIẾT LẠI kiểu "date" (chủ: "fix lại lỗi k lọc được ngày", tab Sale & CSKH).
 * Bản cũ là <input type="date"> gốc, ẩn chữ rồi phủ lớp dd/mm/yyyy: máy ngôn ngữ tiếng Anh
 * thì ô gốc nhận THÁNG/NGÀY → gõ 01/10 ra 10/01, gõ 25/09 thì ô trống → không lọc. Nay:
 *   · ô CHỮ thật, gõ dd/mm/yyyy (tự chèn "/"), tách ngày ở lib/ngay-go.ts;
 *   · nút lịch bên phải = <input type="date"> trong suốt, bấm mở lịch native (showPicker);
 *   · form GET: <input type="hidden" name> mang ISO yyyy-mm-dd như cũ — máy chủ không đổi.
 * Kiểu "datetime-local" giữ cách cũ (bấm vào là mở lịch).
 *
 * Controlled: truyền value + onChange (nhận chuỗi ISO, "" khi xoá / gõ chưa đủ). Uncontrolled: defaultValue.
 */
export function DateField(props: {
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
  return props.type === "datetime-local" ? <DateTimeField {...props} /> : <NgayField {...props} />;
}

function NgayField({
  name,
  id,
  value,
  defaultValue,
  onChange,
  className,
  min,
  max,
  required,
}: Parameters<typeof DateField>[0]) {
  const controlled = value !== undefined;
  const [inner, setInner] = useState(defaultValue ?? "");
  const iso = (controlled ? value : inner) ?? "";
  const [chu, setChu] = useState(goTuIso(iso));
  const [sai, setSai] = useState(false);
  const lich = useRef<HTMLInputElement>(null);

  // Cha đổi value (controlled) → cập nhật chữ, trừ khi chữ đang gõ đã khớp ngày đó.
  // Làm ngay lúc render (mẫu React "cập nhật state khi prop đổi") thay vì useEffect — luật lint Next 16.4.
  const [valueTruoc, setValueTruoc] = useState(value);
  if (controlled && value !== valueTruoc) {
    setValueTruoc(value);
    if (isoTuGo(chu) !== (value ?? "")) setChu(goTuIso(value));
  }

  const datIso = (v: string) => {
    if (!controlled) setInner(v);
    onChange?.(v);
  };

  return (
    <div className={cn("relative", className)}>
      {name && <input type="hidden" name={name} value={iso} />}
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/yyyy"
        required={required}
        value={chu}
        aria-invalid={sai || undefined}
        onChange={(e) => {
          const t = dinhDangGo(e.target.value);
          setChu(t);
          setSai(false);
          const v = isoTuGo(t);
          if (v) datIso(v);
          else if (iso) datIso("");
        }}
        onBlur={() => setSai(chu !== "" && isoTuGo(chu) == null)}
        className={cn(
          "border-input bg-card h-9 w-full rounded-lg border pr-9 pl-3 text-sm tabular-nums shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors pointer-coarse:h-11",
          "placeholder:text-muted-foreground hover:border-foreground/20 focus-visible:border-ring focus-visible:ring-ring/30 focus-visible:ring-3",
          sai && "border-rose-500 focus-visible:border-rose-500",
        )}
      />
      {/* Nút lịch: ô date gốc trong suốt phủ đúng biểu tượng — bấm là mở lịch native. */}
      <CalendarDays className="text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2" aria-hidden />
      <input
        ref={lich}
        type="date"
        tabIndex={-1}
        aria-label="Chọn ngày trên lịch"
        value={iso}
        min={min}
        max={max}
        onClick={() => {
          try {
            lich.current?.showPicker?.();
          } catch {
            /* trình duyệt cũ: tự mở khi bấm */
          }
        }}
        onChange={(e) => {
          const v = e.target.value;
          setChu(goTuIso(v));
          setSai(false);
          datIso(v);
        }}
        className="absolute top-0 right-0 h-full w-9 cursor-pointer opacity-0"
      />
    </div>
  );
}

function DateTimeField({
  name,
  id,
  value,
  defaultValue,
  onChange,
  className,
  min,
  max,
  required,
}: Parameters<typeof DateField>[0]) {
  const [inner, setInner] = useState(defaultValue ?? "");
  const controlled = value !== undefined;
  const iso = (controlled ? value : inner) ?? "";
  const display = iso ? formatDateTime(iso) : "";

  return (
    <div className={cn("relative", className)}>
      <input
        id={id}
        type="datetime-local"
        name={name}
        value={iso}
        min={min}
        max={max}
        required={required}
        // 07/10/2026: bấm vào ô là mở lịch — không gõ tay vào phần chữ đã ẩn (thứ tự
        // ngày/tháng theo ngôn ngữ máy, dễ đảo — xem NgayField).
        onClick={(e) => {
          try {
            e.currentTarget.showPicker?.();
          } catch {
            /* bỏ qua */
          }
        }}
        onChange={(e) => {
          if (!controlled) setInner(e.target.value);
          onChange?.(e.target.value);
        }}
        className={cn(
          "border-input bg-card h-9 w-full cursor-pointer rounded-lg border px-3 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors pointer-coarse:h-11",
          "hover:border-foreground/20 focus-visible:border-ring focus-visible:ring-ring/30 focus-visible:ring-3",
          "text-transparent [color-scheme:light]",
          "[&::-webkit-datetime-edit]:opacity-0",
          "[&::-webkit-calendar-picker-indicator]:opacity-100 [&::-webkit-calendar-picker-indicator]:cursor-pointer",
        )}
      />
      <span className="pointer-events-none absolute inset-y-0 left-3 right-9 flex items-center truncate text-sm">
        {display || <span className="text-muted-foreground">dd/mm/yyyy --:--</span>}
      </span>
    </div>
  );
}
