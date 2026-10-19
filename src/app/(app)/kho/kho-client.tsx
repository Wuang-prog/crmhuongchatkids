"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, PackagePlus, RotateCcw, Trash2, TriangleAlert } from "lucide-react";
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
import { nhapKhoTay, resetTonKho, xoaNhapKhoTay } from "./actions";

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

type SpChon = { nhanhId: number; ten: string; ma: string | null };

/** NHẬP KHO TAY (admin / QL / kho). Số âm = điều chỉnh giảm, chỉ admin. */
export function NhapKhoForm({ projectId, sanPham, choGiam }: { projectId: number; sanPham: SpChon[]; choGiam: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tim, setTim] = useState("");
  const [chon, setChon] = useState<SpChon | null>(null);
  const [sl, setSl] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  const [dang, start] = useTransition();
  const goiY = useMemo(() => {
    const t = tim.trim().toLowerCase();
    if (t.length < 1) return [];
    return sanPham.filter((s) => s.ten.toLowerCase().includes(t) || (s.ma ?? "").toLowerCase().includes(t)).slice(0, 8);
  }, [tim, sanPham]);
  const soSl = Math.trunc(Number(sl));

  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o) {
          setTim("");
          setChon(null);
          setSl("");
          setGhiChu("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" className="pointer-coarse:h-11">
          <PackagePlus className="size-4" /> Nhập kho
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading">Nhập kho</DialogTitle>
          <DialogDescription>
            Cộng hàng vào tồn CRM{choGiam ? " (số âm = điều chỉnh giảm)" : ""}. Hàng đã có phiếu nhập trên Nhanh thì CRM tự
            cộng — không nhập lại ở đây kẻo trùng.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!chon) return void toast.error("Chọn sản phẩm.");
            start(async () => {
              const r = await nhapKhoTay({ projectId, nhanhId: chon.nhanhId, sl: soSl, ghiChu });
              if (!r.ok) return void toast.error(r.loi);
              toast.success(`Đã ${soSl > 0 ? "nhập" : "giảm"} ${Math.abs(soSl)} · ${chon.ten}`);
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="nk-sp">Sản phẩm</Label>
            {chon ? (
              <div className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-sm">
                <span className="min-w-0 truncate">
                  {chon.ten}
                  {chon.ma && <span className="text-muted-foreground ml-1.5 font-mono text-xs">{chon.ma}</span>}
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={() => setChon(null)}>
                  Đổi
                </Button>
              </div>
            ) : (
              <>
                <Input id="nk-sp" value={tim} onChange={(e) => setTim(e.target.value)} placeholder="Gõ tên hoặc mã sản phẩm…" autoComplete="off" />
                {goiY.length > 0 && (
                  <ul className="max-h-56 overflow-y-auto rounded-md border text-sm">
                    {goiY.map((s) => (
                      <li key={s.nhanhId}>
                        <button type="button" className="hover:bg-muted w-full px-2.5 py-1.5 text-left" onClick={() => setChon(s)}>
                          {s.ten}
                          {s.ma && <span className="text-muted-foreground ml-1.5 font-mono text-xs">{s.ma}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nk-sl">Số lượng</Label>
            <Input id="nk-sl" value={sl} onChange={(e) => setSl(e.target.value.replace(choGiam ? /[^\d-]/g : /[^\d]/g, ""))} inputMode="numeric" placeholder="vd 100" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nk-gc">Ghi chú</Label>
            <Input id="nk-gc" value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} placeholder="vd nhập lô tháng 10, kiểm kho bù…" maxLength={300} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={dang || !chon || !soSl}>
              {dang && <LoaderCircle className="animate-spin" />}
              Lưu
            </Button>
          </DialogFooter>
        </form>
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
