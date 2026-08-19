"use client";

import { useEffect, useState } from "react";

/**
 * Chỉ DỰNG cây con khi màn hình đủ rộng — khác hẳn `hidden md:block` (ẩn bằng CSS
 * nhưng vẫn dựng đủ DOM). Dùng cho màn nặng như Kanban: 9.342 DOM node vẫn được tạo
 * trên điện thoại chỉ để rồi bị CSS che đi = tốn pin + giật, mà kéo-thả cảm ứng lại
 * không dùng được.
 *
 * `ok === null` (chưa đo xong) → chưa dựng gì: tránh nháy thông báo "xem trên máy
 * tính" một nhịp trên desktop.
 */
export function DesktopOnly({
  children,
  fallback,
  minWidth = 768,
}: {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  minWidth?: number;
}) {
  const [ok, setOk] = useState<boolean | null>(null);

  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${minWidth}px)`);
    const doc = () => setOk(mq.matches);
    doc();
    mq.addEventListener("change", doc);
    return () => mq.removeEventListener("change", doc);
  }, [minWidth]);

  if (ok === null) return null;
  return <>{ok ? children : fallback}</>;
}
