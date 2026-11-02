"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { nhanHangHoan } from "./actions";

type Dong = { pid: number; ten: string; sl: number };

/**
 * NÚT "NHẬN HÀNG" một đơn hoàn (02/11/2026). Mặc định nhập lại đủ; kho sửa số lỗi / nhập lại — thiếu tự tính.
 * Máy chủ kiểm lại mọi số (nhanHangHoan → lib/kho-hoan.ts).
 */
export function NutNhanHoan({ projectId, nguon, donId, maDon, dong }: { projectId: number; nguon: "don" | "san"; donId: number; maDon: string; dong: Dong[] }) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [so, setSo] = useState<Record<number, { nhap: string; loi: string }>>({});
  const [ghiChu, setGhiChu] = useState("");
  const [dang, start] = useTransition();

  const doc = (v: string | undefined) => Math.max(0, Math.trunc(Number(v)) || 0);
  const tinh = dong.map((d) => {
    const x = so[d.pid] ?? { nhap: String(d.sl), loi: "0" };
    const nhap = doc(x.nhap);
    const loi = doc(x.loi);
    return { ...d, x, nhap, loi, thieu: d.sl - nhap - loi };
  });
  const sai = tinh.some((d) => d.thieu < 0);

  return (
    <Dialog
      open={mo}
      onOpenChange={(v: boolean) => {
        setMo(v);
        if (v) {
          setSo({});
          setGhiChu("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" className="pointer-coarse:h-11">
          <PackageCheck className="size-4" aria-hidden /> Nhận hàng
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-heading">Nhận hàng hoàn · đơn {maDon}</DialogTitle>
          <DialogDescription>Kiểm từng sản phẩm. Nhập lại kho = cộng vào tồn bán được; hàng lỗi không cộng; thiếu tự tính.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {tinh.map((d) => (
            <div key={d.pid} className="rounded-lg border p-2.5">
              <p className="text-sm font-medium">
                {d.ten} <span className="text-muted-foreground font-normal">· trên đơn {d.sl}</span>
              </p>
              <div className="mt-1.5 grid grid-cols-3 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="text-muted-foreground">Nhập lại kho</span>
                  <Input
                    inputMode="numeric"
                    value={d.x.nhap}
                    onChange={(e) => setSo({ ...so, [d.pid]: { ...d.x, nhap: e.target.value } })}
                    className="h-9 tabular-nums max-md:text-base"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-muted-foreground">Lỗi / hỏng</span>
                  <Input
                    inputMode="numeric"
                    value={d.x.loi}
                    onChange={(e) => setSo({ ...so, [d.pid]: { ...d.x, loi: e.target.value } })}
                    className="h-9 tabular-nums max-md:text-base"
                  />
                </label>
                <div className="space-y-1">
                  <span className="text-muted-foreground">Thiếu / mất</span>
                  <p className={cn("flex h-9 items-center rounded-md border px-2 text-sm font-semibold tabular-nums", d.thieu < 0 ? "border-destructive text-destructive" : d.thieu > 0 ? "text-amber-700" : "text-muted-foreground")}>
                    {d.thieu < 0 ? "vượt số đơn" : d.thieu}
                  </p>
                </div>
              </div>
            </div>
          ))}
          <Textarea value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} rows={2} maxLength={300} placeholder="Ghi chú (vd hộp móp 1, bưu cục làm mất 2 gói)…" className="max-md:text-base" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setMo(false)}>
            Thôi
          </Button>
          <Button
            disabled={dang || sai}
            onClick={() =>
              start(async () => {
                const r = await nhanHangHoan({ projectId, nguon, donId, dong: tinh.map((d) => ({ pid: d.pid, nhap: d.nhap, loi: d.loi })), ghiChu });
                if (!r.ok) return void toast.error(r.loi);
                toast.success(`Đã nhận đơn ${maDon}: nhập lại ${r.tongNhap}${r.tongLoi ? ` · lỗi ${r.tongLoi}` : ""}${r.tongThieu ? ` · thiếu ${r.tongThieu}` : ""}`);
                setMo(false);
                router.refresh();
              })
            }
          >
            {dang ? <LoaderCircle className="animate-spin" /> : <PackageCheck className="size-4" />} Xác nhận nhận hàng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
