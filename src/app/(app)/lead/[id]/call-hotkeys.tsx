"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { CallNav } from "@/lib/call-queue";

/**
 * Phím tắt khi GỌI TUẦN TỰ (chỉ mount khi có thanh Trước/Tiếp) — gọi cả ngày không rời
 * bàn phím:
 *   g          → gọi số (mở tel: + ghi log 'goi')
 *   → / n / .  → khách kế
 *   ← / p / ,  → khách trước
 * Bỏ qua khi con trỏ đang ở ô nhập (input/textarea/select) để không cướp phím lúc gõ.
 */
export function CallHotkeys({
  nav,
  phone,
  leadId,
}: {
  nav: CallNav;
  phone: string;
  leadId: number;
}) {
  const router = useRouter();

  useEffect(() => {
    const href = (id: number) =>
      `/lead/${id}?from=${nav.key}${nav.qs ? `&${nav.qs}` : ""}`;

    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el?.isContentEditable
      )
        return;

      const k = e.key.toLowerCase();
      if (k === "g") {
        e.preventDefault();
        fetch(`/api/leads/${leadId}/call`, { method: "POST" }).catch(() => {});
        window.location.href = `tel:${phone}`;
      } else if ((k === "arrowright" || k === "n" || k === ".") && nav.nextId) {
        e.preventDefault();
        router.push(href(nav.nextId));
      } else if ((k === "arrowleft" || k === "p" || k === ",") && nav.prevId) {
        e.preventDefault();
        router.push(href(nav.prevId));
      }
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nav, phone, leadId, router]);

  return null;
}
