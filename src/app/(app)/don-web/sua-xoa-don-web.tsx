"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { EyeOff, LoaderCircle, Pencil, Plus, Trash2, TriangleAlert, X } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import type { DonWeb } from "@/lib/web-ket-noi";
import { tinhTongDonWeb } from "@/lib/don-web-thuan";
import { formatMoney } from "@/lib/format";
import { suaDonWeb, xoaDonWeb, type SuaDonWebInput } from "./actions";

/** CÔNG CỤ ADMIN trên thẻ đơn website (15/10/2026): sửa đơn, xóa / gỡ khỏi tab. Xem actions.ts. */
export function SuaXoaDonWeb({ leadId, don, coDon }: { leadId: number; don: DonWeb; coDon: boolean }) {
  return (
    <div className="ml-auto flex gap-1">
      <NutSua leadId={leadId} don={don} />
      <NutXoa leadId={leadId} don={don} coDon={coDon} />
    </div>
  );
}

const tuDon = (d: DonWeb): SuaDonWebInput => ({
  ten: d.ten,
  sdt: d.sdt,
  diaChi: d.diaChi ?? "",
  sanPham: d.sanPham.map((x) => ({ ...x })),
  giam: d.giam,
  phiShip: d.phiShip,
  thanhToan: d.thanhToan ?? "",
  maGiam: d.maGiam ?? "",
  hang: d.hang ?? "",
  qua: d.qua ?? "",
});

const soNhap = (s: string) => Number(s.replace(/[^\d]/g, "")) || 0;

function NutSua({ leadId, don }: { leadId: number; don: DonWeb }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [dang, start] = useTransition();
  const [f, setF] = useState<SuaDonWebInput>(() => tuDon(don));
  const doi = (p: Partial<SuaDonWebInput>) => setF((x) => ({ ...x, ...p }));
  const doiSp = (i: number, p: Partial<SuaDonWebInput["sanPham"][number]>) =>
    setF((x) => ({ ...x, sanPham: x.sanPham.map((s, j) => (j === i ? { ...s, ...p } : s)) }));
  const { tamTinh, tong } = tinhTongDonWeb(f);

  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o) setF(tuDon(don));
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 px-2 pointer-coarse:h-9" title="Sửa đơn (admin)">
          <Pencil className="size-3.5" /> Sửa
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading">Sửa đơn web {don.ma}</DialogTitle>
          <DialogDescription>Chỉ admin. Tổng tự tính lại; mọi thay đổi ghi nhật ký khách. Không đụng đơn Nhanh.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await suaDonWeb(leadId, f);
              if (!r.ok) return void toast.error(r.loi);
              toast.success("Đã lưu đơn web");
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="dw-ten">Tên khách</Label>
              <Input id="dw-ten" value={f.ten} onChange={(e) => doi({ ten: e.target.value })} required maxLength={120} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dw-sdt">Số điện thoại</Label>
              <Input id="dw-sdt" value={f.sdt} onChange={(e) => doi({ sdt: e.target.value })} inputMode="tel" required />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="dw-dc">Địa chỉ giao</Label>
            <Textarea id="dw-dc" value={f.diaChi} onChange={(e) => doi({ diaChi: e.target.value })} rows={2} maxLength={500} />
          </div>

          <div className="space-y-1.5">
            <Label>Sản phẩm (tên · SL · đơn giá)</Label>
            {f.sanPham.map((x, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <Input value={x.ten} onChange={(e) => doiSp(i, { ten: e.target.value })} placeholder="Tên sản phẩm" className="min-w-0 flex-1" maxLength={200} />
                <Input value={String(x.sl)} onChange={(e) => doiSp(i, { sl: soNhap(e.target.value) })} inputMode="numeric" className="w-14 text-right" aria-label="Số lượng" />
                <Input
                  value={x.gia ? x.gia.toLocaleString("vi-VN") : ""}
                  onChange={(e) => doiSp(i, { gia: soNhap(e.target.value) })}
                  inputMode="numeric"
                  placeholder="0"
                  className="w-28 text-right"
                  aria-label="Đơn giá"
                />
                <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" onClick={() => doi({ sanPham: f.sanPham.filter((_, j) => j !== i) })} aria-label="Bỏ dòng">
                  <X className="size-4" />
                </Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => doi({ sanPham: [...f.sanPham, { ten: "", sl: 1, gia: 0 }] })}>
              <Plus className="size-3.5" /> Thêm sản phẩm
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="dw-giam">Giảm (đ)</Label>
              <Input id="dw-giam" value={f.giam ? f.giam.toLocaleString("vi-VN") : ""} onChange={(e) => doi({ giam: soNhap(e.target.value) })} inputMode="numeric" placeholder="0" className="text-right" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dw-ship">Phí ship (đ)</Label>
              <Input id="dw-ship" value={f.phiShip ? f.phiShip.toLocaleString("vi-VN") : ""} onChange={(e) => doi({ phiShip: soNhap(e.target.value) })} inputMode="numeric" placeholder="0" className="text-right" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dw-ma">Mã giảm</Label>
              <Input id="dw-ma" value={f.maGiam} onChange={(e) => doi({ maGiam: e.target.value })} maxLength={60} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dw-hang">Hạng thành viên</Label>
              <Input id="dw-hang" value={f.hang} onChange={(e) => doi({ hang: e.target.value })} maxLength={60} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dw-tt">Thanh toán</Label>
              <Input id="dw-tt" value={f.thanhToan} onChange={(e) => doi({ thanhToan: e.target.value })} placeholder="cod / bank" maxLength={60} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dw-qua">Quà tặng</Label>
              <Input id="dw-qua" value={f.qua} onChange={(e) => doi({ qua: e.target.value })} maxLength={300} />
            </div>
          </div>

          <p className="bg-muted/50 flex justify-between rounded-md px-2 py-1.5 text-sm tabular-nums">
            <span className="text-muted-foreground">Tạm tính {formatMoney(tamTinh)}</span>
            <b>TỔNG {formatMoney(tong)}</b>
          </p>
          <DialogFooter>
            <Button type="submit" disabled={dang}>
              {dang && <LoaderCircle className="animate-spin" />}
              Lưu
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function NutXoa({ leadId, don, coDon }: { leadId: number; don: DonWeb; coDon: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [lyDo, setLyDo] = useState("");
  const [dang, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive h-7 px-2 pointer-coarse:h-9" title="Xóa đơn (admin)">
          <Trash2 className="size-3.5" /> Xóa
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2">
            <TriangleAlert className="text-destructive size-5" /> Xóa đơn web {don.ma}?
          </DialogTitle>
          <DialogDescription>
            {coDon ? (
              <>
                Khách <b>đã có đơn / đã chốt</b> → CRM chỉ <b>gỡ đơn này khỏi tab Đơn website</b>. Hồ sơ khách, đơn Nhanh,
                doanh thu <b>giữ nguyên</b>.
              </>
            ) : (
              <>
                Đơn <b>chưa có đơn Nhanh / tiền</b> → <b>xóa hẳn</b> đơn web và hồ sơ khách tạo từ đơn này,{" "}
                <b>không khôi phục được</b>. (Nếu hệ thống thấy khách đã có tiền, sẽ tự chuyển sang chỉ gỡ khỏi tab.)
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor={`xdw-${leadId}`}>Lý do (ghi nhật ký)</Label>
          <Input id={`xdw-${leadId}`} value={lyDo} onChange={(e) => setLyDo(e.target.value)} placeholder="vd: đơn thử, đơn trùng, khách đặt nhầm…" maxLength={300} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Thôi
          </Button>
          <Button
            variant="destructive"
            disabled={dang}
            onClick={() =>
              start(async () => {
                const r = await xoaDonWeb(leadId, lyDo);
                if (!r.ok) return void toast.error(r.loi);
                toast.success(r.daXoaHan ? "Đã xóa đơn web" : "Đã gỡ đơn khỏi tab — khách & doanh thu giữ nguyên");
                setOpen(false);
                router.refresh();
              })
            }
          >
            {dang ? <LoaderCircle className="animate-spin" /> : coDon ? <EyeOff className="size-4" /> : <Trash2 className="size-4" />}
            {coDon ? "Gỡ khỏi tab" : "Xóa hẳn"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
