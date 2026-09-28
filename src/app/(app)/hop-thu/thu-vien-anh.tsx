"use client";

import { useEffect, useState } from "react";
import { Check, ImagePlus, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { cn } from "@/lib/utils";

type Anh = { url: string; soLan: number; cuoi: string };

/**
 * THƯ VIỆN ẢNH (28/09/2026 — chủ gửi ảnh "Thư mục ảnh" của Pancake: "thêm mục gửi ảnh gần
 * đây"). Ảnh gần đây = ảnh shop đã gửi cho khách 60 ngày (lib/anh-gan-day.ts), chọn nhiều
 * ảnh một lúc; hoặc tải ảnh từ máy. Danh sách tải MỘT lần mỗi lần mở trang.
 */
export function ThuVienAnh({
  mo,
  doiMo,
  conversationId,
  conCho,
  chon,
  taiTuMay,
}: {
  mo: boolean;
  doiMo: (v: boolean) => void;
  conversationId: number;
  /** Còn thêm được mấy ảnh (tối đa 10 ảnh / lần gửi). */
  conCho: number;
  chon: (urls: string[]) => void;
  taiTuMay: () => void;
}) {
  const laDt = useIsMobile();
  const [ds, setDs] = useState<Anh[] | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [daChon, setDaChon] = useState<string[]>([]);

  useEffect(() => {
    if (!mo || ds) return;
    let huy = false;
    fetch(`/api/hop-thu/anh-gan-day?conversationId=${conversationId}`)
      .then((r) => r.json())
      .then((d) => {
        if (huy) return;
        if (d?.ok) setDs(d.anh);
        else setLoi("Chưa tải được ảnh gần đây.");
      })
      .catch(() => !huy && setLoi("Lỗi mạng khi tải ảnh."));
    return () => {
      huy = true;
    };
  }, [mo, ds, conversationId]);

  return (
    <Sheet
      open={mo}
      onOpenChange={(v: boolean) => {
        doiMo(v);
        if (!v) setDaChon([]);
      }}
    >
      <SheetContent
        side={laDt ? "bottom" : "right"}
        className={cn("gap-0 p-0", laDt ? "max-h-[88dvh] rounded-t-2xl" : "w-[34rem] sm:max-w-[34rem]")}
      >
        <div className="border-border/60 flex items-center gap-2 border-b py-3 pr-12 pl-4">
          <SheetTitle className="flex-1 text-base">Thư viện ảnh</SheetTitle>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              doiMo(false);
              taiTuMay();
            }}
          >
            <ImagePlus className="size-4" aria-hidden /> Tải ảnh từ máy
          </Button>
        </div>
        <p className="text-muted-foreground px-4 pt-2 text-xs">
          Ảnh gần đây — ảnh shop đã gửi cho khách 60 ngày qua, mới nhất trước. Chọn tối đa {conCho} ảnh.
        </p>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {loi ? (
            <p className="text-sm text-red-600">{loi}</p>
          ) : !ds ? (
            <p className="text-muted-foreground flex items-center gap-2 text-sm">
              <LoaderCircle className="size-4 animate-spin" aria-hidden /> Đang tải ảnh…
            </p>
          ) : ds.length === 0 ? (
            <p className="text-muted-foreground text-sm">Chưa có ảnh nào shop gửi gần đây.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {ds.map((a) => {
                const on = daChon.includes(a.url);
                return (
                  <button
                    key={a.url}
                    type="button"
                    onClick={() =>
                      setDaChon((cu) =>
                        on ? cu.filter((x) => x !== a.url) : cu.length >= conCho ? cu : [...cu, a.url],
                      )
                    }
                    aria-pressed={on}
                    title={`Đã gửi ${a.soLan.toLocaleString("vi-VN")} lần`}
                    className={cn(
                      "relative aspect-square overflow-hidden rounded-lg border-2",
                      on ? "border-primary" : "border-transparent",
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={a.url} alt="" loading="lazy" className="size-full object-cover" />
                    {on && (
                      <span className="bg-primary text-primary-foreground absolute top-1 right-1 rounded-full p-0.5">
                        <Check className="size-3.5" aria-hidden />
                      </span>
                    )}
                    <span className="absolute bottom-0 left-0 rounded-tr bg-black/55 px-1 text-[10px] text-white">
                      {a.soLan.toLocaleString("vi-VN")}×
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="border-border/60 flex justify-end gap-2 border-t px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="ghost" onClick={() => doiMo(false)}>
            Huỷ
          </Button>
          <Button
            disabled={daChon.length === 0}
            onClick={() => {
              chon(daChon);
              setDaChon([]);
              doiMo(false);
            }}
          >
            Chọn {daChon.length > 0 ? `(${daChon.length})` : ""}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
