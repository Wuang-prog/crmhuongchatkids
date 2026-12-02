"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BellRing, X } from "lucide-react";

const KHOA_AN = "hc-an-moi-thong-bao";

/**
 * MỜI BẬT THÔNG BÁO (28/09/2026) — như Zalo hỏi lần đầu: máy hỗ trợ mà chưa bật (chưa
 * từng hỏi quyền) thì hiện một dải nhỏ; bấm "Ẩn" thì 7 ngày sau mới hiện lại. Không tự hỏi
 * quyền (iPhone bắt buộc hỏi trong cú bấm, và hỏi bất ngờ thì người dùng hay bấm Từ chối).
 */
export function MoiBatThongBao() {
  const [hien, setHien] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    let hen: ReturnType<typeof setTimeout> | undefined;
    try {
      if (!("Notification" in window) || !("serviceWorker" in navigator)) return;
      if (Notification.permission !== "default") return;
      const laIphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const laApp =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (laIphone && !laApp) return; // Safari thường: trang Thông báo sẽ hướng dẫn riêng
      // Điện thoại / máy tính bảng chưa cài app: dải "Cài app" (cai-app.tsx) mời trước, đỡ hai dải chồng nhau.
      if (!laApp && window.matchMedia("(pointer: coarse)").matches && localStorage.getItem("hc-da-cai-app") !== "1") return;
      const an = Number(localStorage.getItem(KHOA_AN) ?? 0);
      if (Date.now() - an < 7 * 86_400_000) return;
      // Hiện sau 1 giây — trang đã ổn định, dải nhắc không làm giật bố cục lúc tải.
      hen = setTimeout(() => setHien(true), 1000);
    } catch {
      /* localStorage bị chặn — thôi */
    }
    return () => clearTimeout(hen);
  }, []);

  if (!hien || pathname === "/thong-bao") return null;
  return (
    // Điện thoại đang trong 1 cuộc Chat Website: ẩn để khung chat + ô trả lời vừa đúng màn.
    <div className="bg-primary text-primary-foreground mb-2 flex items-center gap-2 rounded-xl px-3 py-2 text-sm shadow-sm max-md:[body:has([data-chat-web-gon])_&]:hidden">
      <BellRing className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        Bật thông báo để nhận tin khách, khách được chia… ngay trên điện thoại như Zalo.
      </span>
      <Link
        href="/thong-bao"
        className="bg-primary-foreground text-primary shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold"
      >
        Bật
      </Link>
      <button
        type="button"
        aria-label="Ẩn"
        className="shrink-0 rounded p-1 hover:bg-white/15"
        onClick={() => {
          try {
            localStorage.setItem(KHOA_AN, String(Date.now()));
          } catch {}
          setHien(false);
        }}
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
