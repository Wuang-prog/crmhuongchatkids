"use client";

import { useEffect, useState } from "react";

/**
 * Đồng hồ CHUNG cho mọi thẻ lead trên màn — 1 `setInterval` duy nhất cho cả trang,
 * không phải mỗi thẻ một cái. `/my` có thể render 500 thẻ: 500 bộ đếm riêng = 500 lần
 * setState mỗi nhịp, điện thoại giật ngay.
 *
 * Giá trị đầu lấy bằng lazy initializer (`useState(() => …)`) nên vẫn CHÍNH XÁC ngay
 * lần render đầu — kể cả render trên server — thay vì đọc một biến module đã cũ.
 */
const TICK_MS = 30_000;
const subs = new Set<(n: number) => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function batDau() {
  if (timer) return;
  timer = setInterval(() => {
    const n = Date.now();
    for (const s of subs) s(n);
  }, TICK_MS);
}

/** Mốc "bây giờ" (ms), tự nhích mỗi 30 giây. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    subs.add(setNow);
    batDau();
    return () => {
      subs.delete(setNow);
      if (subs.size === 0 && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
  }, []);
  return now;
}
