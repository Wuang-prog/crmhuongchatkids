"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useNow } from "@/hooks/use-now";
import { CircleCheck, LoaderCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { resendPurchaseCapi } from "@/app/(app)/projects/ad-actions";

// Sau khi chốt, Purchase CAPI bắn trong after() (hậu-response) nên chưa xong ngay
// lúc trang refresh → nếu hiện "chưa gửi" luôn thì dễ hiểu nhầm auto fail. Trong
// cửa sổ ngắn kể từ closed_at, hiện "đang gửi…" + tự refresh vài lần chờ after()
// xong. Hết cửa sổ/hết lượt mà vẫn chưa gửi → mới coi là chưa gửi (cho nút gửi lại).
const PENDING_WINDOW_MS = 120_000; // 2 phút
const MAX_AUTO_REFRESH = 4; // ~10s (4 × 2.5s)

export function CapiStatus({
  leadId,
  sent,
  eventId,
  at,
  closedAt,
  isAdmin,
}: {
  leadId: number;
  sent: boolean;
  eventId: string | null;
  at: string | null;
  closedAt: string | null;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tries, setTries] = useState(0);

  // Date.now() KHÔNG được gọi trong thân render (hàm bất tịnh → kết quả nhảy mỗi lần
  // re-render). Render chỉ dùng dữ liệu THUẦN (prop + state); phép so với thời gian
  // hiện tại đẩy hết vào effect bên dưới.
  const withinWindow =
    closedAt != null &&
    Number.isFinite(Date.parse(closedAt)) &&
    tries < MAX_AUTO_REFRESH;
  // 03/09/2026 — PHẢI TÍNH CẢ CỬA SỔ THỜI GIAN Ở ĐÂY, không chỉ trong effect.
  // Trước đây `waiting` (dùng cho JSX) thiếu phép so thời gian, nên lead chốt từ HÔM QUA
  // mà Purchase CAPI hỏng sẽ: hiện mãi "đang gửi…" kèm vòng xoay, trong khi effect thoát
  // ngay nên `tries` mãi = 0 → điều kiện không bao giờ đổi → nhánh else chứa nút "Gửi lại
  // CAPI" (chỉ admin thấy) KHÔNG BAO GIỜ render. Đơn chốt thật không bao giờ về được Meta,
  // mà tối ưu quảng cáo lại chạy trên số liệu thiếu đó.
  // Dùng `useNow()` (đồng hồ chung, nhích 30 giây) thay vì Date.now() trong thân render:
  // giữ render THUẦN và không lệch hydration giữa server với máy.
  const bayGio = useNow();
  const conTrongCuaSo =
    closedAt != null && bayGio - Date.parse(closedAt) < PENDING_WINDOW_MS;
  // Dùng cho JSX (thuần từ prop + state, không có hàm bất tịnh).
  const waiting = !sent && withinWindow && conTrongCuaSo;

  useEffect(() => {
    if (!(!sent && withinWindow && conTrongCuaSo)) return;
    const t = setTimeout(() => {
      setTries((n) => n + 1);
      router.refresh();
    }, 2500);
    return () => clearTimeout(t);
  }, [sent, withinWindow, conTrongCuaSo, closedAt, tries, router]);

  function resend() {
    startTransition(async () => {
      const res = await resendPurchaseCapi({ leadId });
      if (res.ok) toast.success("Đã báo đơn chốt lên Facebook Ads");
      else toast.error(res.error);
      router.refresh();
    });
  }

  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {sent ? (
        <span className="text-status-chot flex items-center gap-1">
          <CircleCheck className="size-3.5" aria-hidden />
          Đã báo đơn chốt lên Facebook Ads
          {eventId && <span className="font-mono">· {eventId}</span>}
          {at && <span>· {formatDateTime(at)}</span>}
        </span>
      ) : waiting ? (
        <span className="flex items-center gap-1.5">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
          Đang báo đơn chốt lên Facebook Ads…
        </span>
      ) : (
        <>
          <span>Chưa báo được đơn chốt lên Facebook Ads</span>
          {isAdmin && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7"
              onClick={resend}
              disabled={pending}
            >
              {pending ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <Send className="size-3.5" />
              )}
              Gửi lại
            </Button>
          )}
        </>
      )}
    </div>
  );
}
