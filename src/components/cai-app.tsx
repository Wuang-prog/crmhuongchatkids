"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Copy, Download, EllipsisVertical, Share, SquarePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { SU_KIEN_CAI, docKieuCai, hienHopCai, type KieuCai } from "@/lib/cai-app";

/** CÀI CRM THÀNH APP (02/12/2026) — xem lib/cai-app.ts. */
function dangKy(bao: () => void) {
  window.addEventListener(SU_KIEN_CAI, bao);
  const mq = window.matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", bao);
  return () => {
    window.removeEventListener(SU_KIEN_CAI, bao);
    mq.removeEventListener("change", bao);
  };
}

/** null = đang dựng ở máy chủ / chưa biết. */
export function useKieuCai(): KieuCai | null {
  return useSyncExternalStore<KieuCai | null>(dangKy, docKieuCai, () => null);
}

function Buoc({ so, children }: { so: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="bg-primary text-primary-foreground flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold">
        {so}
      </span>
      <span className="min-w-0 flex-1 pt-0.5 text-sm leading-relaxed">{children}</span>
    </li>
  );
}

function linkCai() {
  return `${window.location.origin}/cai-app`;
}

/** Hướng dẫn theo từng loại máy (dùng trong hộp thoại và trang /cai-app). */
export function HuongDanCai({ kieu }: { kieu: KieuCai }) {
  if (kieu === "da-cai") {
    return <p className="text-sm">CRM đang chạy như app trên máy này rồi. Lần sau anh/chị mở bằng biểu tượng <b>HC Kids CRM</b> ngoài màn hình.</p>;
  }
  if (kieu === "trong-app") {
    const android = /Android/i.test(navigator.userAgent);
    return (
      <div className="space-y-3">
        <p className="text-sm">
          Đang mở CRM <b>bên trong Zalo / Facebook / Messenger</b> — ở đây không cài app được. Mở bằng{" "}
          {android ? "Chrome" : "Safari"} rồi bấm Cài lại:
        </p>
        <ol className="space-y-2.5">
          <Buoc so={1}>
            Bấm nút <b>⋯</b> hoặc <b>⋮</b> ở góc trên, chọn <b>Mở bằng trình duyệt</b> /{" "}
            <b>{android ? "Mở trong Chrome" : "Mở trong Safari"}</b>.
          </Buoc>
          <Buoc so={2}>Không thấy mục đó thì chép link dưới đây, mở {android ? "Chrome" : "Safari"} và dán vào.</Buoc>
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              navigator.clipboard
                .writeText(linkCai())
                .then(() => toast.success("Đã chép link — mở trình duyệt và dán vào"))
                .catch(() => toast.error(linkCai()))
            }
          >
            <Copy /> Chép link
          </Button>
          {android && (
            <Button asChild size="sm">
              <a href={`intent://${window.location.host}/cai-app#Intent;scheme=https;package=com.android.chrome;end`}>
                Mở bằng Chrome
              </a>
            </Button>
          )}
        </div>
      </div>
    );
  }
  if (kieu === "ios") {
    return (
      <div className="space-y-3">
        <p className="text-muted-foreground text-xs">iPhone / iPad không cho trang web tự cài — làm 3 bước trong Safari:</p>
        <ol className="space-y-2.5">
          <Buoc so={1}>
            Bấm nút <b>Chia sẻ</b> <Share className="inline size-4 align-text-bottom" aria-label="Chia sẻ" /> (thanh dưới
            cùng trên iPhone, góc trên bên phải trên iPad). Có thể phải bấm <b>⋯</b> trước.
          </Buoc>
          <Buoc so={2}>
            Kéo xuống, chọn <b>Thêm vào MH chính</b> <SquarePlus className="inline size-4 align-text-bottom" aria-hidden />.
          </Buoc>
          <Buoc so={3}>
            Bấm <b>Thêm</b>. Biểu tượng <b>HC Kids CRM</b> hiện ngoài màn hình — từ giờ mở CRM bằng biểu tượng đó (nhận được
            thông báo như Zalo).
          </Buoc>
        </ol>
      </div>
    );
  }
  // co-the / tu-cai: trình duyệt chưa đưa sự kiện cài (đã cài rồi, hoặc trình duyệt khác) → menu trình duyệt.
  return (
    <div className="space-y-3">
      <ol className="space-y-2.5">
        <Buoc so={1}>
          Bấm menu trình duyệt <EllipsisVertical className="inline size-4 align-text-bottom" aria-label="menu" /> (góc trên bên
          phải).
        </Buoc>
        <Buoc so={2}>
          Chọn <b>Cài đặt ứng dụng</b> / <b>Thêm vào màn hình chính</b> (Chrome, Samsung Internet) hoặc{" "}
          <b>Ứng dụng → Cài đặt trang web này dưới dạng ứng dụng</b> (Edge).
        </Buoc>
        <Buoc so={3}>
          Không thấy mục đó là máy đã cài rồi — tìm biểu tượng <b>HC Kids CRM</b> ngoài màn hình / trong danh sách ứng
          dụng.
        </Buoc>
      </ol>
    </div>
  );
}

/** Bấm: có sự kiện cài → hộp "Cài đặt" của trình duyệt ngay; không thì mở hướng dẫn đúng loại máy. */
export function useNutCai() {
  const kieu = useKieuCai();
  const [moHd, setMoHd] = useState(false);
  // Trình duyệt cũ chỉ cho cài khi trang có service worker — đăng ký /sw.js (chỉ nhận thông báo, không cache) nếu chưa.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .getRegistration("/")
      .then((r) => r ?? navigator.serviceWorker.register("/sw.js", { scope: "/" }))
      .catch(() => {});
  }, []);
  async function bam() {
    if (kieu === "co-the") {
      const kq = await hienHopCai();
      if (kq === "accepted") toast.success("Đang cài — biểu tượng HC Kids CRM sẽ hiện ngoài màn hình.");
      if (kq !== "khong-co") return;
    }
    setMoHd(true);
  }
  const hopThoai = kieu ? (
    <Dialog open={moHd} onOpenChange={setMoHd}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading">Cài CRM thành app</DialogTitle>
          <DialogDescription>Mở nhanh như Zalo, toàn màn hình, nhận thông báo tin khách.</DialogDescription>
        </DialogHeader>
        <HuongDanCai kieu={kieu} />
      </DialogContent>
    </Dialog>
  ) : null;
  return { kieu, bam, hopThoai };
}

export function NutCaiApp({ className, size = "lg" }: { className?: string; size?: "sm" | "lg" | "default" }) {
  const { kieu, bam, hopThoai } = useNutCai();
  if (kieu === "da-cai") return <p className="text-sm font-medium text-emerald-600">✓ Máy này đã mở CRM dạng app.</p>;
  return (
    <>
      <Button type="button" size={size} className={className} onClick={bam} disabled={!kieu}>
        <Download /> Cài app CRM
      </Button>
      {hopThoai}
    </>
  );
}

const KHOA_AN = "hc-an-moi-cai-app";
const KHOA_DA_CAI = "hc-da-cai-app";

/**
 * Dải mời cài (layout app): chỉ trên máy CẢM ỨNG (điện thoại / máy tính bảng) hoặc khi trình duyệt sẵn sàng cài,
 * chưa chạy dạng app; "Ẩn" → 14 ngày sau mới hiện. Đã bấm cài ở máy này (appinstalled) thì thôi.
 */
export function MoiCaiApp() {
  const { kieu, bam, hopThoai } = useNutCai();
  const [an, setAn] = useState(true);
  useEffect(() => {
    const hen = setTimeout(() => {
      try {
        const luc = Number(localStorage.getItem(KHOA_AN) ?? 0);
        const daCai = localStorage.getItem(KHOA_DA_CAI) === "1";
        setAn(daCai || Date.now() - luc < 14 * 86_400_000);
      } catch {
        setAn(false);
      }
    }, 800);
    return () => clearTimeout(hen);
  }, []);
  if (!kieu || kieu === "da-cai" || an) return hopThoai;
  const camUng = window.matchMedia("(pointer: coarse)").matches;
  if (!camUng && kieu !== "co-the") return hopThoai;
  return (
    <>
      <div
        className={cn(
          "bg-primary text-primary-foreground mb-2 flex items-center gap-2 rounded-xl px-3 py-2 text-sm shadow-sm",
          "max-md:[body:has([data-chat-mo])_&]:hidden max-md:[body:has([data-chat-web-gon])_&]:hidden",
        )}
      >
        <Download className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">Cài CRM thành app trên máy này — mở nhanh như Zalo, nhận thông báo tin khách.</span>
        <button
          type="button"
          onClick={bam}
          className="bg-primary-foreground text-primary shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold"
        >
          Cài app
        </button>
        <button
          type="button"
          aria-label="Ẩn"
          className="shrink-0 rounded p-1 hover:bg-white/15"
          onClick={() => {
            try {
              localStorage.setItem(KHOA_AN, String(Date.now()));
            } catch {}
            setAn(true);
          }}
        >
          <X className="size-4" />
        </button>
      </div>
      {hopThoai}
    </>
  );
}
