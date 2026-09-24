import Link from "next/link";
import { ArrowLeft, ArrowRight, ListChecks } from "lucide-react";
import type { CallNav } from "@/lib/call-queue";

/**
 * MỤC 18 + 20 — thanh gọi tuần tự: "← Trước · 7/80 · Tiếp →".
 * Gọi xong 1 số bấm "Tiếp" là sang khách kế, KHÔNG phải quay lại danh sách rồi lướt
 * xuống tìm. Link mang theo ?from= để giữ nguyên hàng gọi khi chuyển.
 */
export function CallNavBar({ nav }: { nav: CallNav }) {
  // Giữ nguyên bộ lọc (qs) khi sang lead trước/kế — nếu không, "Tiếp" nhảy vào danh sách
  // KHÁC với cái đang xem.
  const suffix = nav.qs ? `&${nav.qs}` : "";
  const to = (id: number) => `/lead/${id}?from=${nav.key}${suffix}`;
  const backHref =
    nav.key === "leads"
      ? `/leads${nav.qs ? `?${nav.qs}` : ""}`
      : nav.key === "my-care"
        ? `/my?tab=care${nav.qs ? `&${nav.qs}` : ""}`
        : "/my";
  return (
    <nav
      aria-label="Điều hướng danh sách gọi"
      className="bg-card border-border sticky top-0 z-10 mb-3 flex items-center gap-2 rounded-lg border p-2"
    >
      <Link
        href={backHref}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/40 inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11"
      >
        <ListChecks className="size-3.5" aria-hidden />
        {nav.label}
      </Link>

      {/* Gợi ý phím tắt — chỉ hiện trên màn rộng (desktop, nơi có bàn phím). */}
      <span className="text-muted-foreground ml-auto hidden text-[11px] lg:inline">
        Phím: <kbd className="font-mono">g</kbd> gọi ·{" "}
        <kbd className="font-mono">→</kbd> tiếp
      </span>

      <span className="text-muted-foreground text-sm tabular-nums lg:ml-3">
        <b className="text-foreground">{nav.index}</b>
        <span className="mx-0.5">/</span>
        {nav.total}
      </span>

      <div className="flex items-center gap-1">
        {nav.prevId ? (
          <Link
            href={to(nav.prevId)}
            aria-label="Khách trước"
            className="border-border hover:bg-muted focus-visible:ring-ring/40 inline-flex size-9 items-center justify-center rounded-md border transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:size-11"
          >
            <ArrowLeft className="size-4" />
          </Link>
        ) : (
          <span className="border-border text-muted-foreground/40 inline-flex size-9 items-center justify-center rounded-md border pointer-coarse:size-11">
            <ArrowLeft className="size-4" aria-hidden />
          </span>
        )}
        {nav.nextId ? (
          <Link
            href={to(nav.nextId)}
            className="bg-primary text-primary-foreground focus-visible:ring-ring/40 inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
          >
            Tiếp
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        ) : (
          <span className="bg-muted text-muted-foreground inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium pointer-coarse:h-11">
            Hết danh sách
          </span>
        )}
      </div>
    </nav>
  );
}
