"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, ExternalLink, LoaderCircle, PackageSearch, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { LichSuMuaView } from "@/components/lich-su-mua-view";
import type { LichSuMua } from "@/lib/lich-su-mua";
import { cn } from "@/lib/utils";
import { layLichSuDonChatWeb } from "./actions";

type KetQua = { ls: LichSuMua | null; leadId: number | null; luc: number };

/**
 * NÚT + CỬA SỔ "LỊCH SỬ ĐẶT HÀNG" trong đầu khung Chat Website (30/10/2026). Mở mới tải — chỉ đơn của khách
 * ô đang mở (máy chủ kiểm quyền + nhận diện theo SĐT). Điện thoại: toàn màn hình; máy tính: hộp rộng, cuộn.
 * Chỉ XEM — đổi trạng thái đơn vẫn ở hồ sơ khách / Nhanh như cũ.
 */
export function LichSuDonChat({ phien, ten, sdt, soDon }: { phien: string; ten: string; sdt: string | null; soDon: number }) {
  const [mo, setMo] = useState(false);
  const [kq, setKq] = useState<KetQua | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [dang, start] = useTransition();

  function tai() {
    setLoi(null);
    start(async () => {
      try {
        const r = await layLichSuDonChatWeb(phien);
        if (!r.ok) return void setLoi(r.loi);
        setKq({ ls: r.ls, leadId: r.leadId, luc: r.luc });
      } catch {
        setLoi("Không tải được lịch sử đơn — kiểm tra mạng rồi thử lại.");
      }
    });
  }

  const tong = kq?.ls?.tong.soDon ?? soDon;
  return (
    <Dialog
      open={mo}
      onOpenChange={(v: boolean) => {
        setMo(v);
        if (v) tai();
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          title="Xem lịch sử đặt hàng"
          aria-label="Xem lịch sử đặt hàng"
          className="shrink-0 gap-1.5 max-md:text-primary max-md:hover:bg-primary/10 max-md:size-10 max-md:rounded-full max-md:border-0 max-md:bg-transparent max-md:px-0 max-md:shadow-none"
        >
          <PackageSearch className="size-4 max-md:size-5" aria-hidden />
          <span className="max-md:hidden">Lịch sử đặt hàng</span>
          {soDon > 0 && <span className="bg-primary/10 text-primary rounded-full px-1.5 text-[11px] font-semibold tabular-nums max-md:hidden">{soDon}</span>}
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[88dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl max-sm:top-0 max-sm:left-0 max-sm:h-[100dvh] max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0">
        <DialogHeader className="border-b px-4 pt-4 pb-3 text-left max-sm:pt-[max(1rem,env(safe-area-inset-top))]">
          <DialogTitle className="font-heading pr-8">Lịch sử đặt hàng</DialogTitle>
          <DialogDescription className="flex flex-wrap gap-x-2 text-sm">
            <span className="text-foreground font-medium">{ten}</span>
            {sdt && <span className="tabular-nums">{sdt}</span>}
            <span>· {tong} đơn</span>
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
          {dang && !kq ? (
            <div className="space-y-2" aria-busy>
              <p className="text-muted-foreground flex items-center gap-2 text-sm">
                <LoaderCircle className="size-4 animate-spin" aria-hidden /> Đang tải đơn của khách…
              </p>
              {[0, 1, 2].map((i) => (
                <div key={i} className="bg-muted h-14 animate-pulse rounded-lg" />
              ))}
            </div>
          ) : loi ? (
            <div className="border-destructive/30 bg-destructive/5 text-destructive flex items-start gap-2 rounded-lg border p-3 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">{loi}</span>
              <Button type="button" size="sm" variant="outline" onClick={tai} disabled={dang}>
                <RotateCw className={cn("size-3.5", dang && "animate-spin")} aria-hidden /> Thử lại
              </Button>
            </div>
          ) : !kq ? null : !kq.leadId ? (
            <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-center text-sm">
              {sdt ? "SĐT này chưa có hồ sơ khách trong CRM — chưa có đơn hàng." : "Khách chưa để lại SĐT nên chưa xác định được đơn hàng."}
            </p>
          ) : kq.ls ? (
            <div className="space-y-3">
              <LichSuMuaView ls={kq.ls} now={kq.luc} />
              <Link href={`/lead/${kq.leadId}`} className="text-primary inline-flex items-center gap-1 text-sm font-medium hover:underline">
                <ExternalLink className="size-3.5" aria-hidden /> Mở hồ sơ khách (chi tiết đơn, địa chỉ giao)
              </Link>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">Không thấy hồ sơ khách.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
