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
  carriers,
  defaultSource,
}: {
  leadId: number;
  defaultName: string;
  defaultMobile: string;
  defaultAddress: string;
  defaultCod: number | null;
  productLabel: string;
  isMock: boolean;
  reship?: boolean;
  carriers: { id: number; name: string }[];
  defaultSource: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // 1 khóa idempotency / mỗi lần MỞ dialog: double-click/retry trong cùng lần mở → cùng
  // khóa → server dedup (không tạo 2 đơn). Mở lại để "lên đơn lại" = khóa mới = đơn mới.
  const [idemKey, setIdemKey] = useState("");
  const [name, setName] = useState(defaultName);
  const [mobile, setMobile] = useState(defaultMobile);
  const [address, setAddress] = useState(defaultAddress);
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [ward, setWard] = useState("");
  const [goods, setGoods] = useState(defaultCod != null ? String(defaultCod) : "");
  const [shipFee, setShipFee] = useState("");
  const [deposit, setDeposit] = useState("");
  const [source, setSource] = useState(defaultSource);
  const [carrierId, setCarrierId] = useState(
    carriers.length ? String(carriers[0].id) : "",
  );
  const [customerNote, setCustomerNote] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [pending, startTransition] = useTransition();

  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  // COD khách trả khi nhận = tiền hàng + phí ship − đã cọc (số Nhanh thu hộ).
  const codPreview = Math.max(
    0,
    (Number(goods) || 0) + (Number(shipFee) || 0) - (Number(deposit) || 0),
  );

  function submit() {
    startTransition(async () => {
      const res = await createShippingOrder({
        leadId,
        customerName: name,
        customerMobile: mobile,
        customerAddress: address,
        cityName: city,
        districtName: district,
        wardName: ward,
        goodsAmount: num(goods),
        shipFee: num(shipFee),
        moneyDeposit: num(deposit),
        carrierId: carrierId ? Number(carrierId) : null,
        source,
        customerNote,
        internalNote,
        idempotencyKey: idemKey,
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
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        if (o) setIdemKey(crypto.randomUUID());
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button variant={reship ? "outline" : "default"} className="h-11 w-full">
          <Truck />
          {reship ? "Lên đơn lại" : "Lên đơn Nhanh.vn"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[88vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2">
            <Truck className="size-4" aria-hidden />
            Lên đơn giao hàng
          </DialogTitle>
          <DialogDescription>
            Kiểm tra thông tin rồi đẩy sang Nhanh.vn.
            {isMock && (
              <span className="text-accent-warm font-medium">
                {" "}
                Đang CHẾ ĐỘ THỬ (chưa cắm API thật) — đơn không đẩy ra Nhanh.
              </span>
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ship-source">Nguồn đơn</Label>
            <Input
              id="ship-source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
            <p className="text-muted-foreground text-xs">
              Tự điền từ nguồn lead — sửa lại nếu cần.
            </p>
          </div>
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
              className="font-mono tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ship-address">Địa chỉ giao</Label>
            <Textarea
              id="ship-address"
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Số nhà, đường…"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="ship-city" className="text-xs">Tỉnh/TP</Label>
              <Input id="ship-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Hà Nội" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ship-district" className="text-xs">Quận/Huyện</Label>
              <Input id="ship-district" value={district} onChange={(e) => setDistrict(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ship-ward" className="text-xs">Phường/Xã</Label>
              <Input id="ship-ward" value={ward} onChange={(e) => setWard(e.target.value)} />
            </div>
          </div>
          <div className="bg-muted text-muted-foreground rounded-md px-2.5 py-2 text-sm">
            Sản phẩm: <span className="text-foreground">{productLabel}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="ship-goods">Tiền hàng (₫)</Label>
              <Input id="ship-goods" type="number" inputMode="numeric" min={0} step={1000} value={goods} onChange={(e) => setGoods(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ship-fee">Phí ship báo khách (₫)</Label>
              <Input id="ship-fee" type="number" inputMode="numeric" min={0} step={1000} value={shipFee} onChange={(e) => setShipFee(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="ship-deposit">Đã cọc/CK (₫)</Label>
              <Input id="ship-deposit" type="number" inputMode="numeric" min={0} step={1000} value={deposit} onChange={(e) => setDeposit(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ship-carrier">Hãng vận chuyển</Label>
              <select
                id="ship-carrier"
                value={carrierId}
                onChange={(e) => setCarrierId(e.target.value)}
                className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm pointer-coarse:min-h-11"
              >
                {carriers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="bg-status-chot/10 border-status-chot/30 flex items-center justify-between rounded-md border px-3 py-2">
            <span className="text-sm font-medium">COD khách trả khi nhận</span>
            <span className="text-status-chot font-heading text-base font-semibold tabular-nums">
              {formatMoney(codPreview)}
            </span>
          </div>
          <p className="text-muted-foreground text-xs">
            = tiền hàng + phí ship − đã cọc. Đây là số Nhanh thu hộ (mặc định tiền
            hàng = giá trị thật khi chốt {formatMoney(defaultCod)}).
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="ship-cnote">Ghi chú khách (in trên đơn)</Label>
            <Textarea id="ship-cnote" rows={2} value={customerNote} onChange={(e) => setCustomerNote(e.target.value)} placeholder="vd: giao giờ hành chính, gọi trước…" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ship-inote">Ghi chú nội bộ</Label>
            <Textarea id="ship-inote" rows={2} value={internalNote} onChange={(e) => setInternalNote(e.target.value)} placeholder="Nội bộ CSKH…" />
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
