"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Target } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/format";
import { docSoTien } from "@/lib/doc-so-tien";
import { datMucTieuThang } from "./muc-tieu-action";

export function MucTieuDialog({
  projectId,
  thang,
  nhanThang,
  hienTai,
}: {
  projectId: number;
  thang: string;
  nhanThang: string;
  hienTai: number | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState(hienTai ? String(hienTai) : "");
  const [pending, startTransition] = useTransition();
  const so = docSoTien(raw);

  function luu() {
    if (!so || so <= 0) {
      toast.error("Nhập số tiền mục tiêu, ví dụ 900tr hoặc 900.000.000");
      return;
    }
    startTransition(async () => {
      const r = await datMucTieuThang({ projectId, thang, doanhThu: so });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`Đã đặt mục tiêu tháng ${nhanThang}: ${formatMoney(so)}`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={hienTai ? "outline" : "default"} className="h-8">
          <Target className="size-3.5" />
          {hienTai ? "Sửa mục tiêu" : "Đặt mục tiêu"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Mục tiêu doanh thu tháng {nhanThang}</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          <Input
            autoFocus
            inputMode="decimal"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && luu()}
            placeholder="VD: 900tr · 0,9 tỷ · 900.000.000"
            className="h-11 text-base"
          />
          <p className="text-muted-foreground text-xs">
            {so ? (
              <>
                = <span className="text-foreground font-semibold">{formatMoney(so)}</span>
              </>
            ) : (
              "Gõ số kèm 'tr' hoặc 'tỷ' cho nhanh."
            )}
          </p>
        </div>
        <DialogFooter>
          <Button onClick={luu} disabled={pending || !so}>
            {pending && <LoaderCircle className="size-4 animate-spin" />}
            Lưu mục tiêu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
