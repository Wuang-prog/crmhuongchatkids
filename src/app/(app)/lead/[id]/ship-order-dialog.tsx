"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/format";
import { createShippingOrder } from "./ship-actions";

export function ShipOrderDialog({
  leadId,
  defaultName,
  defaultMobile,
  defaultAddress,
  defaultCod,
  productLabel,
  isMock,
  reship,
}: {
  leadId: number;
  defaultName: string;
  defaultMobile: string;
  defaultAddress: string;
  defaultCod: number | null;
  productLabel: string;
  isMock: boolean;
  reship?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(defaultName);
  const [mobile, setMobile] = useState(defaultMobile);
  const [address, setAddress] = useState(defaultAddress);
  const [cod, setCod] = useState(defaultCod != null ? String(defaultCod) : "");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      const res = await createShippingOrder({
        leadId,
        customerName: name,
        customerMobile: mobile,
        customerAddress: address,
        codAmount: cod.trim() === "" ? null : Number(cod),
        note,
      });
      if (res.ok) {
        toast.success(
          `Đã lên đơn ${res.nhanhOrderId}${res.isMock ? " (chế độ thử)" : ""}`,
        );
        setOpen(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={reship ? "outline" : "default"} className="h-11 w-full">
          <Truck />
          {reship ? "Lên đơn lại" : "Lên đơn Nhanh.vn"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2">
            <Truck className="size-4" aria-hidden />
            Lên đơn giao hàng
          </DialogTitle>
          <DialogDescription>
            Kiểm tra thông tin giao rồi đẩy sang Nhanh.vn.
            {isMock && (
              <span className="text-accent-warm font-medium">
                {" "}
                Đang chạy CHẾ ĐỘ THỬ (chưa cắm API thật) — đơn không đẩy ra Nhanh.
              </span>
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ship-name">Tên người nhận</Label>
            <Input id="ship-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ship-mobile">Số điện thoại</Label>
            <Input
              id="ship-mobile"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              inputMode="tel"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ship-address">Địa chỉ giao</Label>
            <Textarea
              id="ship-address"
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh…"
            />
          </div>
          <div className="bg-muted text-muted-foreground rounded-md px-2.5 py-2 text-sm">
            Sản phẩm: <span className="text-foreground">{productLabel}</span>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ship-cod">Tiền thu hộ COD (₫)</Label>
            <Input
              id="ship-cod"
              type="number"
              inputMode="numeric"
              min={0}
              step={1000}
              value={cod}
              onChange={(e) => setCod(e.target.value)}
            />
            <p className="text-muted-foreground text-xs">
              Mặc định = giá trị thật khi chốt ({formatMoney(defaultCod)}).
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ship-note">Ghi chú giao hàng</Label>
            <Textarea
              id="ship-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="vd: giao giờ hành chính, gọi trước khi giao…"
            />
          </div>
          <Button onClick={submit} disabled={pending || !mobile.trim()} className="h-11 w-full">
            {pending && <LoaderCircle className="animate-spin" />}
            {isMock ? "Tạo đơn thử" : "Đẩy đơn sang Nhanh.vn"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
