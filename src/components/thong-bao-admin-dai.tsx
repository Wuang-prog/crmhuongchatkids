"use client";

import { useEffect, useState } from "react";
import { Megaphone, X } from "lucide-react";
import { dongThongBao, layThongBaoAdmin } from "@/lib/thong-bao-admin-actions";
import type { ThongBaoDangHien } from "@/lib/thong-bao-admin";

/**
 * DẢI THÔNG BÁO TỪ ADMIN (01/12/2026, lib/thong-bao-admin.ts): ghim trên đầu vùng nội dung, hiện từ lúc người nhận
 * mở CRM trong số phút admin đặt (mặc định 5), hoặc tới khi bấm ×. Hỏi lại mỗi 60 giây + khi quay lại tab, nên tin
 * gửi lúc đang mở CRM cũng hiện.
 */
export function ThongBaoAdminDai() {
  const [ds, setDs] = useState<(ThongBaoDangHien & { den: number })[]>([]);

  useEffect(() => {
    let huy = false;
    const tai = () =>
      layThongBaoAdmin()
        .then((r) => {
          if (huy) return;
          const bay = Date.now();
          setDs(r.map((x) => ({ ...x, den: bay + x.conMs })));
        })
        .catch(() => {
          /* mạng lỗi — lượt sau */
        });
    // Chỉ hỏi khi tab đang mở trước mắt: hỏi là bắt đầu đếm phút hiện, tab ẩn thì người nhận chưa thấy.
    if (document.visibilityState === "visible") void tai();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void tai();
    }, 60_000);
    const khiHien = () => {
      if (document.visibilityState === "visible") void tai();
    };
    document.addEventListener("visibilitychange", khiHien);
    return () => {
      huy = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", khiHien);
    };
  }, []);

  // Hết giờ thì tự gỡ (không đợi lượt hỏi sau).
  useEffect(() => {
    if (!ds.length) return;
    const gan = Math.min(...ds.map((x) => x.den));
    const t = setTimeout(() => setDs((d) => d.filter((x) => x.den > Date.now() + 500)), Math.max(1000, gan - Date.now()));
    return () => clearTimeout(t);
  }, [ds]);

  if (!ds.length) return null;
  return (
    <div className="sticky top-0 z-30 mb-3 space-y-2">
      {ds.map((x) => (
        <div key={x.id} role="alert" className="border-primary/50 bg-card flex gap-3 rounded-xl border-2 p-3 shadow-lg">
          <Megaphone className="text-primary mt-0.5 size-5 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{x.tieuDe}</p>
            <p className="mt-0.5 text-sm break-words whitespace-pre-wrap">{x.noiDung}</p>
            <p className="text-muted-foreground mt-1 text-xs">Thông báo từ {x.nguoiGui}</p>
          </div>
          <button
            type="button"
            aria-label="Đóng thông báo"
            className="text-muted-foreground hover:text-foreground -m-1 grid size-9 shrink-0 place-items-center rounded-lg"
            onClick={() => {
              setDs((d) => d.filter((y) => y.id !== x.id));
              void dongThongBao(x.id).catch(() => {});
            }}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}
