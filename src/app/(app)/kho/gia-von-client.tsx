"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Pencil, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { suaGiaVon } from "./actions";

/**
 * Ô GIÁ VỐN ADMIN SỬA ĐƯỢC (30/10/2026). Chỉ render cho admin (kho/page.tsx) — máy chủ vẫn tự kiểm quyền
 * ở suaGiaVon. Bấm số → ô nhập; "Về giá Nhanh" bỏ giá sửa tay.
 */
export function OGiaVon({
  projectId,
  nhanhId,
  ten,
  giaVon,
  giaVonNhanh,
  suaTay,
  binhQuan,
}: {
  projectId: number;
  nhanhId: number;
  ten: string;
  giaVon: number;
  giaVonNhanh: number;
  /** Mô tả lần sửa tay ("Sửa bởi … lúc …"), null = đang dùng giá Nhanh. */
  suaTay: string | null;
  /** Cách ra giá bình quân (05/11/2026): tổng giá trị ÷ tổng số lượng từ tồn đầu + phiếu nhập; null = chưa có. */
  binhQuan: string | null;
}) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [v, setV] = useState("");
  const [dang, start] = useTransition();

  function luu(gia: number | null) {
    start(async () => {
      const r = await suaGiaVon({ projectId, nhanhId, giaVon: gia });
      if (!r.ok) return void toast.error(r.loi);
      toast.success(gia == null ? `Đã về giá vốn Nhanh · ${ten}` : `Giá vốn ${ten}: ${formatMoney(gia)}`);
      setMo(false);
      router.refresh();
    });
  }

  const so = Number(v.replace(/[^\d]/g, ""));
  return (
    <Popover
      open={mo}
      onOpenChange={(x: boolean) => {
        setMo(x);
        if (x) setV(giaVon ? String(giaVon) : "");
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          title={suaTay ?? binhQuan ?? "Giá vốn Nhanh — bấm để sửa"}
          className={cn(
            "hover:bg-muted inline-flex items-center gap-1 rounded px-1 py-0.5 tabular-nums pointer-coarse:min-h-9",
            suaTay || binhQuan ? "text-foreground font-semibold" : "text-muted-foreground",
          )}
        >
          {giaVon ? formatMoney(giaVon) : "—"}
          {suaTay ? (
            <span className="bg-primary/10 text-primary rounded px-1 text-[10px] font-semibold">sửa</span>
          ) : binhQuan ? (
            <span className="bg-primary/10 text-primary rounded px-1 text-[10px] font-semibold">BQ</span>
          ) : null}
          <Pencil className="size-3 opacity-60" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-2.5 text-sm">
        <div>
          <p className="font-semibold leading-snug">Giá vốn · {ten}</p>
          <p className="text-muted-foreground text-xs">
            Giá vốn Nhanh: {giaVonNhanh ? formatMoney(giaVonNhanh) : "chưa có"}
            {binhQuan ? ` · ${binhQuan}` : ""}
            {suaTay ? ` · ${suaTay}` : ""}
          </p>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!v.trim()) return void toast.error("Nhập giá vốn (đồng).");
            luu(so);
          }}
        >
          <Input
            autoFocus
            inputMode="numeric"
            value={v}
            onChange={(e) => setV(e.target.value)}
            placeholder="Giá vốn (đồng)"
            aria-label="Giá vốn mới"
            className="h-9 min-w-0 flex-1 tabular-nums max-md:text-base"
          />
          <Button type="submit" size="sm" disabled={dang} className="h-9">
            {dang ? <LoaderCircle className="animate-spin" /> : null} Lưu
          </Button>
        </form>
        {v.trim() && <p className="text-muted-foreground text-xs tabular-nums">= {formatMoney(so)}</p>}
        {suaTay && (
          <Button type="button" variant="ghost" size="sm" disabled={dang} onClick={() => luu(null)} className="text-muted-foreground h-8 px-2">
            <RotateCcw className="size-3.5" aria-hidden /> Bỏ giá sửa tay
          </Button>
        )}
        <p className="text-muted-foreground text-[11px] leading-snug">Chỉ admin thấy và sửa. Thứ tự dùng: giá sửa tay, rồi bình quân, rồi giá Nhanh. Áp cho giá trị tồn ở Kho, lợi nhuận Shopee và lợi nhuận TLS; không ghi sang Nhanh.</p>
      </PopoverContent>
    </Popover>
  );
}
