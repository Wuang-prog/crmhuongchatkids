/**
 * CÀI CRM THÀNH APP (02/12/2026 — chủ: "1 nút là tự động cài CRM thành app trên điện thoại, máy tính bảng").
 * Android / máy tính (Chrome, Edge, Samsung Internet): trình duyệt bắn `beforeinstallprompt` — script nhỏ ở root
 * layout (`SCRIPT_BAT_CAI`) giữ lại sự kiện vào `window.__hcCai`, nút "Cài app" gọi `.prompt()` (trình duyệt vẫn hỏi
 * lại 1 lần "Cài đặt" — không bỏ được). iPhone / iPad: Apple KHÔNG cho trang web tự cài → hướng dẫn Chia sẻ → Thêm
 * vào Màn hình chính. Mở trong Zalo / Facebook / Messenger (trình duyệt nhúng) → không cài được, nhắc mở bằng
 * Safari / Chrome.
 */
export type KieuCai = "da-cai" | "co-the" | "ios" | "trong-app" | "tu-cai";

export type SuKienCai = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    __hcCai?: SuKienCai | null;
  }
}

export const SU_KIEN_CAI = "hc-cai-doi";

/** Chạy TRƯỚC khi React dựng (đặt trong <head>) — sự kiện có thể tới sớm hơn lúc hydrate. */
export const SCRIPT_BAT_CAI = `(function(){try{window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__hcCai=e;window.dispatchEvent(new Event("${SU_KIEN_CAI}"))});window.addEventListener("appinstalled",function(){window.__hcCai=null;try{localStorage.setItem("hc-da-cai-app","1")}catch(_){}window.dispatchEvent(new Event("${SU_KIEN_CAI}"))})}catch(_){}})();`;

/** Trình duyệt nhúng trong app chat / mạng xã hội — không có nút cài. */
export function laTrinhDuyetNhung(ua: string): boolean {
  return /Zalo|FBAN|FBAV|FB_IAB|FBIOS|Instagram|Messenger|Line\/|TikTok|musical_ly/i.test(ua);
}

/** iPhone / iPad (iPadOS báo là Mac nhưng có cảm ứng). */
export function laIos(ua: string, platform: string, soChamToiDa: number): boolean {
  return /iPhone|iPad|iPod/i.test(ua) || (platform === "MacIntel" && soChamToiDa > 1);
}

export function kieuCai(o: {
  daCai: boolean;
  ua: string;
  platform: string;
  soChamToiDa: number;
  coSuKien: boolean;
}): KieuCai {
  if (o.daCai) return "da-cai";
  if (laTrinhDuyetNhung(o.ua)) return "trong-app";
  if (laIos(o.ua, o.platform, o.soChamToiDa)) return "ios";
  if (o.coSuKien) return "co-the";
  return "tu-cai";
}

export function dangChayNhuApp(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function docKieuCai(): KieuCai {
  return kieuCai({
    daCai: dangChayNhuApp(),
    ua: navigator.userAgent,
    platform: navigator.platform ?? "",
    soChamToiDa: navigator.maxTouchPoints ?? 0,
    coSuKien: Boolean(window.__hcCai),
  });
}

/** Hiện hộp "Cài đặt" của trình duyệt. Sự kiện chỉ dùng được MỘT lần. */
export async function hienHopCai(): Promise<"accepted" | "dismissed" | "khong-co"> {
  const e = window.__hcCai;
  if (!e) return "khong-co";
  window.__hcCai = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  window.dispatchEvent(new Event(SU_KIEN_CAI));
  return outcome;
}
