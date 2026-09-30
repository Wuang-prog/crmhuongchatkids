"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { EyeOff, LoaderCircle, Pencil, RotateCcw, Trash2, TriangleAlert } from "lucide-react";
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
import { khoiPhucKhach, suaThongTinKhach, xoaKhach } from "./sua-xoa-actions";

type Khach = { id: number; name: string; phone: string; address: string | null; note: string | null };

/** CÔNG CỤ ADMIN trên hồ sơ khách (01/10/2026): sửa thông tin, xóa / ẩn, khôi phục. */
export function SuaXoaKhach({ k, coDon, daAn }: { k: Khach; coDon: boolean; daAn: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <NutSua k={k} />
      {!daAn && <NutXoa k={k} coDon={coDon} />}
    </div>
  );
}

function NutSua({ k }: { k: Khach }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [dang, start] = useTransition();
  const [f, setF] = useState({ name: k.name, phone: k.phone, address: k.address ?? "", note: k.note ?? "" });
  const doi = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o) setF({ name: k.name, phone: k.phone, address: k.address ?? "", note: k.note ?? "" });
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 pointer-coarse:h-10">
          <Pencil className="size-3.5" /> Sửa thông tin
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading">Sửa thông tin khách</DialogTitle>
          <DialogDescription>Chỉ admin. Mọi thay đổi ghi vào nhật ký của khách.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await suaThongTinKhach({ leadId: k.id, ...f });
              if (!r.ok) return void toast.error(r.loi);
              toast.success("Đã lưu thông tin khách");
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="sk-ten">Tên khách</Label>
            <Input id="sk-ten" value={f.name} onChange={(e) => doi({ name: e.target.value })} required maxLength={120} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sk-sdt">Số điện thoại</Label>
            <Input id="sk-sdt" value={f.phone} onChange={(e) => doi({ phone: e.target.value })} inputMode="tel" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sk-dc">Địa chỉ</Label>
            <Textarea id="sk-dc" value={f.address} onChange={(e) => doi({ address: e.target.value })} rows={2} maxLength={500} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sk-gc">Ghi chú khách</Label>
            <Textarea id="sk-gc" value={f.note} onChange={(e) => doi({ note: e.target.value })} rows={3} maxLength={2000} />
          </div>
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

function NutXoa({ k, coDon }: { k: Khach; coDon: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [lyDo, setLyDo] = useState("");
  const [dang, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive h-8 pointer-coarse:h-10">
          <Trash2 className="size-3.5" /> Xóa khách
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2">
            <TriangleAlert className="text-destructive size-5" /> Xóa khách {k.name}?
          </DialogTitle>
          <DialogDescription>
            {coDon ? (
              <>
                Khách <b>đã có đơn / đã mua</b> → CRM sẽ <b>ẨN</b> khách khỏi mọi danh sách (Thông tin khách hàng, Khách
                hàng, tìm kiếm, hàng gọi/chăm). Đơn Nhanh, COD, doanh thu, báo cáo <b>giữ nguyên</b>. Khôi phục được ở mục
                “Đã ẩn”.
              </>
            ) : (
              <>
                Khách <b>chưa có đơn</b> → <b>xóa hẳn</b> khách và nhật ký, <b>không khôi phục được</b>.
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="xk-ly-do">Lý do (ghi nhật ký)</Label>
          <Input id="xk-ly-do" value={lyDo} onChange={(e) => setLyDo(e.target.value)} placeholder="vd: số ảo, khách trùng, khách yêu cầu xóa…" maxLength={300} />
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
                const r = await xoaKhach({ leadId: k.id, lyDo });
                if (!r.ok) return void toast.error(r.loi);
                toast.success(r.daXoaHan ? "Đã xóa khách" : "Đã ẩn khách — đơn & doanh thu giữ nguyên");
                setOpen(false);
                router.push("/khach-hang");
              })
            }
          >
            {dang ? <LoaderCircle className="animate-spin" /> : coDon ? <EyeOff className="size-4" /> : <Trash2 className="size-4" />}
            {coDon ? "Ẩn khách" : "Xóa hẳn"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Dải báo khách đang ẩn + nút khôi phục (chỉ admin mới mở được trang này). */
export function KhachDangAn({ leadId, lyDo, luc }: { leadId: number; lyDo: string | null; luc: string }) {
  const router = useRouter();
  const [dang, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
      <EyeOff className="size-4" aria-hidden />
      <span>
        Khách <b>đang bị ẩn</b> từ {luc}
        {lyDo ? ` — ${lyDo}` : ""}. Không hiện ở danh sách nào; đơn & doanh thu vẫn tính.
      </span>
      <Button
        size="sm"
        variant="outline"
        className="ml-auto"
        disabled={dang}
        onClick={() =>
          start(async () => {
            const r = await khoiPhucKhach(leadId);
            if (!r.ok) return void toast.error(r.loi);
            toast.success("Đã khôi phục khách");
            router.refresh();
          })
        }
      >
        {dang ? <LoaderCircle className="animate-spin" /> : <RotateCcw className="size-4" />} Khôi phục
      </Button>
    </div>
  );
}
