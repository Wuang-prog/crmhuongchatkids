"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, RotateCcw, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resetTonKho, xoaNhapKhoTay } from "./actions";

/** RESET TỒN VỀ 0 (19/10/2026, chỉ admin) — xem lib/kho-crm.ts. */
export function NutResetKho({ projectId, daCoMoc }: { projectId: number; daCoMoc: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [go, setGo] = useState("");
  const [dang, start] = useTransition();
  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        setGo("");
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="text-destructive pointer-coarse:h-11">
          <RotateCcw className="size-4" /> Reset tồn về 0
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2">
            <TriangleAlert className="text-destructive size-5" /> Reset tồn kho về 0?
          </DialogTitle>
          <DialogDescription>
            Mọi mã của cửa hàng này về <b>0 từ bây giờ</b>
            {daCoMoc ? " (bỏ mốc cũ và các lần nhập trước đó)" : ""}. Sau đó: <b>cộng</b> khi có phiếu nhập trên Nhanh
            hoặc nhập tay trong CRM, <b>trừ</b> khi đơn giao thành công. Đơn đã giao trước lúc reset không bị trừ. Tồn
            trên Nhanh <b>không</b> thay đổi.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="xn-reset">Gõ RESET để xác nhận</Label>
          <Input id="xn-reset" value={go} onChange={(e) => setGo(e.target.value)} autoComplete="off" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Thôi
          </Button>
          <Button
            variant="destructive"
            disabled={dang || go.trim().toUpperCase() !== "RESET"}
            onClick={() =>
              start(async () => {
                const r = await resetTonKho(projectId);
                if (!r.ok) return void toast.error(r.loi);
                toast.success("Đã reset tồn kho về 0");
                setOpen(false);
                router.refresh();
              })
            }
          >
            {dang ? <LoaderCircle className="animate-spin" /> : <RotateCcw className="size-4" />} Reset
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NutXoaNhap({ projectId, id, moTa }: { projectId: number; id: number; moTa: string }) {
  const router = useRouter();
  const [dang, start] = useTransition();
  return (
    <button
      type="button"
      disabled={dang}
      title="Xoá dòng nhập tay"
      className="text-muted-foreground hover:text-destructive rounded p-1.5 disabled:opacity-50"
      onClick={() => {
        if (!confirm(`Xoá dòng nhập kho: ${moTa}?`)) return;
        start(async () => {
          const r = await xoaNhapKhoTay(projectId, id);
          if (!r.ok) return void toast.error(r.loi);
          toast.success("Đã xoá");
          router.refresh();
        });
      }}
    >
      {dang ? <LoaderCircle className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" aria-hidden />}
    </button>
  );
}
