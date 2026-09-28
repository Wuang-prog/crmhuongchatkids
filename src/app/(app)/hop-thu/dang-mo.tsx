"use client";

import { useLinkStatus } from "next/link";
import { LoaderCircle } from "lucide-react";

/**
 * VÒNG XOAY "ĐANG MỞ" trong dòng hội thoại vừa bấm (28/09/2026 — chủ: "tối ưu tốc độ mượt
 * mà"). Máy chủ trả trang ~0,3–0,6 giây; trước đây bấm xong màn đứng im chừng đó nên
 * người dùng tưởng không ăn, bấm lại. Phải nằm BÊN TRONG <Link> (useLinkStatus).
 */
export function DangMo() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span className="bg-card/70 absolute inset-0 flex items-center justify-end pr-3" aria-hidden>
      <LoaderCircle className="text-primary size-4 animate-spin" />
    </span>
  );
}
