"use client";

import { useEffect } from "react";

/**
 * SỐ ĐỎ TRÊN BIỂU TƯỢNG APP (28/09/2026 — "giống Mess, Zalo"). Khi mở app / quay lại app /
 * mỗi phút: hỏi máy chủ còn bao nhiêu hội thoại chờ mình trả lời rồi đặt số lên biểu tượng
 * (iPhone 16.4+ từ Màn hình chính, Android, máy tính cài app). Trả lời hết → số tự mất.
 * Thông báo đẩy cũng mang số này nên app đóng vẫn cập nhật.
 */
export function HuyHieuApp() {
  useEffect(() => {
    const nav = navigator as Navigator & {
      setAppBadge?: (n?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (!nav.setAppBadge) return;
    let huy = false;
    const capNhat = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/thong-bao/dem", { cache: "no-store" });
        const j = (await r.json()) as { so?: number };
        if (huy) return;
        const so = Number(j.so ?? 0);
        if (so > 0) await nav.setAppBadge?.(so);
        else await nav.clearAppBadge?.();
      } catch {
        /* mất mạng — lần sau */
      }
    };
    void capNhat();
    const t = setInterval(capNhat, 60_000);
    document.addEventListener("visibilitychange", capNhat);
    return () => {
      huy = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", capNhat);
    };
  }, []);
  return null;
}
