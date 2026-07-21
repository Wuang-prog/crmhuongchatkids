"use client";

import { usePathname } from "next/navigation";

/**
 * Reveal mượt mỗi lần đổi route (fade-up nhẹ) — cảm giác "sản phẩm SPA cao cấp". Key theo
 * pathname để CSS animation chạy lại mỗi lần điều hướng. reduced-motion tự tắt ở globals.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="hc-reveal">
      {children}
    </div>
  );
}
