"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Package, Receipt, SendHorizontal, ShoppingBag, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { formatDateTime, formatMoney } from "@/lib/format";
import { docDinhKem, dongNguoiTraLoi } from "@/lib/web-chat-thuan";
import type { DongTin } from "@/lib/web-chat-db";
import { traLoiChatWeb } from "./actions";
import { ChonTheSp } from "./chon-the-sp";

const NHAN_TU: Record<string, string> = { khach: "Khách", nv: "Nhân viên", "tu-dong": "Trả lời tự động", "he-thong": "Hệ thống" };

/**
 * KHUNG CHAT WEBSITE (28/10/2026). Hỏi tin mới 4 giây/lần khi tab đang mở (/api/web-chat), gửi trả lời
 * qua server action → web → khách thấy trong khung chat huongchatkids.vn sau vài giây.
 */
export function KhungChat({ phien, tinBanDau, loiBanDau }: { phien: string; tinBanDau: DongTin[]; loiBanDau: string | null }) {
  const router = useRouter();
  const [tin, setTin] = useState<DongTin[]>(tinBanDau);
  const [loi, setLoi] = useState<string | null>(loiBanDau);
  const [nd, setNd] = useState("");
  const [dang, start] = useTransition();
  const day = useRef<HTMLDivElement>(null);
  const tinRef = useRef(tin);
  useEffect(() => {
    tinRef.current = tin;
  }, [tin]);

  const them = useCallback((moi: DongTin[]) => {
    if (!moi.length) return;
    setTin((cu) => {
      const co = new Set(cu.map((t) => t.ma));
      const ra = [...cu, ...moi.filter((t) => !co.has(t.ma))];
      return ra.sort((a, b) => a.luc.localeCompare(b.luc));
    });
  }, []);

  useEffect(() => {
    const id = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const cuoi = tinRef.current.at(-1);
      const sau = cuoi ? new Date(cuoi.luc).getTime() : 0;
      try {
        const r = await fetch(`/api/web-chat?p=${phien}&sau=${sau}`, { cache: "no-store" });
        const j = await r.json();
        if (j.ok) {
          them(j.tin);
          setLoi(j.loi);
        }
      } catch {
        /* mạng chập chờn — lượt sau thử lại */
      }
    }, 4000);
    return () => clearInterval(id);
  }, [phien, them]);

  useEffect(() => {
    day.current?.scrollTo({ top: day.current.scrollHeight });
  }, [tin.length]);

  function gui() {
    const noiDung = nd.trim();
    if (!noiDung) return;
    start(async () => {
      const r = await traLoiChatWeb(phien, noiDung);
      if (!r.ok) return void toast.error(r.loi);
      setNd("");
      if (r.tin) them([r.tin]);
      router.refresh();
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {loi && <p className="border-b bg-amber-50 px-3 py-1.5 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">Chưa kéo được tin mới từ web: {loi}</p>}
      <div ref={day} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3 max-md:px-2.5">
        {tin.length === 0 && <p className="text-muted-foreground text-center text-sm">Chưa có tin.</p>}
        {tin.map((t) => {
          const phai = t.tu === "nv";
          const may = t.tu === "tu-dong" || t.tu === "he-thong";
          const dk = docDinhKem(t.dk);
          const nguoi = dongNguoiTraLoi(t);
          return (
            <div key={t.ma} className={cn("flex flex-col", phai ? "items-end" : "items-start")}>
              <div
                className={cn(
                  "max-w-[85%] min-w-0 rounded-2xl px-3 py-2 text-sm shadow-sm md:max-w-[80%]",
                  phai ? "bg-primary text-primary-foreground" : may ? "bg-muted text-foreground border border-dashed" : "bg-card border",
                )}
              >
                {t.noiDung && <p className="whitespace-pre-wrap break-words">{t.noiDung}</p>}
                {dk?.kieu === "anh" && (
                  <a href={dk.url} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element -- ảnh ngoài (huongchatkids.vn), app không dùng next/image */}
                    <img src={dk.url} alt="Ảnh khách gửi" className="mt-1 max-h-60 max-w-full rounded-lg" />
                  </a>
                )}
                {dk?.kieu === "video" && <video src={dk.url} controls className="mt-1 max-h-60 max-w-full rounded-lg" />}
                {dk?.kieu === "sp" &&
                  (dk.ten || dk.anh ? (
                    // Thẻ SP đầy đủ (web gửi ten/gia/anh từ 28/10/2026): ảnh + tên + giá + Xem trên web.
                    <div className="bg-card text-foreground mt-1 flex w-64 max-w-full gap-2 rounded-xl border p-2">
                      {dk.anh && (
                        // eslint-disable-next-line @next/next/no-img-element -- ảnh ngoài (huongchatkids.vn)
                        <img src={dk.anh} alt="" className="size-16 shrink-0 rounded-lg object-cover" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-xs font-semibold">{dk.ten ?? `Sản phẩm ${dk.id}`}</p>
                        {dk.gia != null && <p className="text-primary text-xs font-bold tabular-nums">{formatMoney(dk.gia)}</p>}
                        <a href={dk.link} target="_blank" rel="noreferrer" className="text-primary mt-1 inline-flex items-center gap-1 text-[11px] font-medium hover:underline">
                          <ShoppingBag className="size-3" aria-hidden /> Xem trên web
                        </a>
                      </div>
                    </div>
                  ) : (
                    <a href={dk.link} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1.5 rounded-md border bg-white/10 px-2 py-1 text-xs">
                      <ShoppingBag className="size-3.5" aria-hidden /> Sản phẩm {dk.id}
                    </a>
                  ))}
                {dk?.kieu === "don" && (
                  <span className="mt-1 inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs">
                    <Receipt className="size-3.5" aria-hidden /> Đơn {dk.ma}
                    {dk.tong != null ? ` · ${formatMoney(dk.tong)}` : ""}
                    {dk.trangThai ? ` · ${dk.trangThai}` : ""}
                  </span>
                )}
                {dk?.kieu === "khac" && (
                  <span className="mt-1 inline-flex items-center gap-1 text-xs opacity-80">
                    <Package className="size-3.5" aria-hidden /> Đính kèm
                  </span>
                )}
                <p className={cn("mt-1 text-[10px]", phai ? "text-primary-foreground/75" : "text-muted-foreground")}>
                  {t.tu === "nv" ? formatDateTime(t.luc) : `${NHAN_TU[t.tu] ?? t.tu} · ${formatDateTime(t.luc)}`}
                </p>
              </div>
              {/* NGƯỜI TRẢ LỜI (30/10/2026) — nội bộ CRM: tên lúc gửi lưu ở CSDL CRM, web không nhận tên này. */}
              {nguoi && (
                <p className="text-muted-foreground mt-0.5 flex max-w-[85%] items-center gap-1 px-1 text-[10.5px] leading-4">
                  <UserRound className="size-3 shrink-0" aria-hidden />
                  <span className="truncate">{nguoi}</span>
                </p>
              )}
            </div>
          );
        })}
      </div>
      <form
        className="flex items-end gap-1.5 border-t p-2 md:gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          gui();
        }}
      >
        <Textarea
          value={nd}
          onChange={(e) => setNd(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              gui();
            }
          }}
          rows={2}
          maxLength={2000}
          placeholder="Trả lời khách…"
          title="Enter gửi, Shift+Enter xuống dòng"
          // Điện thoại: chữ 16px để iPhone không tự phóng to khi chạm ô nhập; cao theo nội dung, tối đa ~5 dòng.
          className="max-h-32 min-h-0 min-w-0 flex-1 resize-none max-md:min-h-11 max-md:text-base max-md:[field-sizing:content]"
        />
        <ChonTheSp phien={phien} daGui={(t) => them([t])} />
        <Button type="submit" disabled={dang || !nd.trim()} aria-label="Gửi" className="shrink-0 pointer-coarse:h-11 max-md:w-11 max-md:px-0">
          {dang ? <LoaderCircle className="animate-spin" /> : <SendHorizontal className="size-4" />} <span className="max-md:hidden">Gửi</span>
        </Button>
      </form>
    </div>
  );
}
