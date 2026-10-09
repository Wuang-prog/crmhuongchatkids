"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Ảnh đại diện THẬT của khách (09/10/2026 — link content.pancake.vn, lib/anh-dai-dien.ts).
 * Ảnh hỏng / hết hạn → hiện lại ô chữ cái (`duPhong`) thay vì biểu tượng ảnh vỡ.
 */
export function AnhAvatar({
  src,
  className,
  style,
  duPhong,
}: {
  src: string;
  className?: string;
  style?: CSSProperties;
  duPhong: ReactNode;
}) {
  const [loi, setLoi] = useState(false);
  if (loi) return <>{duPhong}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ảnh ngoài, nhỏ, không qua tối ưu ảnh Next
    <img
      src={src}
      alt=""
      aria-hidden
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setLoi(true)}
      className={cn("size-7 shrink-0 rounded-full object-cover", className)}
      style={style}
    />
  );
}
