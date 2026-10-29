"use client";

import { useMemo, useState, useTransition } from "react";
import { LoaderCircle, Search, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/format";
import { GOC_WEB, type SpWeb } from "@/lib/web-chat-thuan";
import type { DongTin } from "@/lib/web-chat-db";
import { guiTheSanPham, layDsSanPhamWeb } from "./actions";

const boDau = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase();
const anhDu = (a: string | null) => (!a ? null : /^https?:\/\//.test(a) ? a : `${GOC_WEB}${a.startsWith("/") ? "" : "/"}${a}`);

/** GỬI THẺ SẢN PHẨM cho khách (28/10/2026): chọn từ danh mục web (66 SP), web lưu đủ tên / giá / ảnh. */
export function ChonTheSp({ phien, daGui }: { phien: string; daGui: (t: DongTin) => void }) {
  const [open, setOpen] = useState(false);
  const [ds, setDs] = useState<SpWeb[] | null>(null);
  const [tim, setTim] = useState("");
  const [dangTai, startTai] = useTransition();
  const [dangGui, setDangGui] = useState<string | null>(null);
  const loc = useMemo(() => {
    const t = boDau(tim.trim());
    return (ds ?? []).filter((x) => !t || boDau(x.ten).includes(t) || x.id.includes(t)).slice(0, 60);
  }, [ds, tim]);

  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o && !ds)
          startTai(async () => {
            const kq = await layDsSanPhamWeb();
            if (!kq.length) toast.error("Chưa tải được danh mục sản phẩm từ web.");
            setDs(kq);
          });
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="shrink-0 pointer-coarse:h-11 max-sm:w-11 max-sm:px-0" title="Gửi thẻ sản phẩm" aria-label="Gửi thẻ sản phẩm">
          <ShoppingBag className="size-4" /> <span className="max-sm:hidden">Thẻ SP</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-hidden sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading">Gửi thẻ sản phẩm</DialogTitle>
          <DialogDescription>Khách thấy thẻ có ảnh, tên, giá và nút “Mua ngay” trên khung chat web.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" aria-hidden />
          <Input value={tim} onChange={(e) => setTim(e.target.value)} placeholder="Tìm tên sản phẩm…" className="pl-8" autoFocus />
        </div>
        <ul className="-mx-1 max-h-[55dvh] divide-y overflow-y-auto">
          {dangTai && (
            <li className="text-muted-foreground flex items-center gap-2 p-3 text-sm">
              <LoaderCircle className="size-4 animate-spin" aria-hidden /> Đang tải danh mục…
            </li>
          )}
          {!dangTai && ds && loc.length === 0 && <li className="text-muted-foreground p-3 text-sm">Không thấy sản phẩm.</li>}
          {loc.map((sp) => (
            <li key={sp.id}>
              <button
                type="button"
                disabled={dangGui != null}
                className="hover:bg-muted/60 flex w-full items-center gap-2.5 px-1 py-2 text-left disabled:opacity-60"
                onClick={async () => {
                  setDangGui(sp.id);
                  const r = await guiTheSanPham(phien, sp.id);
                  setDangGui(null);
                  if (!r.ok) return void toast.error(r.loi);
                  toast.success("Đã gửi thẻ sản phẩm");
                  if (r.tin) daGui(r.tin);
                  setOpen(false);
                }}
              >
                {anhDu(sp.anh) ? (
                  // eslint-disable-next-line @next/next/no-img-element -- ảnh ngoài (huongchatkids.vn)
                  <img src={anhDu(sp.anh)!} alt="" className="size-11 shrink-0 rounded-md object-cover" loading="lazy" />
                ) : (
                  <span className="bg-muted size-11 shrink-0 rounded-md" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-sm">{sp.ten}</span>
                  {sp.gia != null && <span className="text-primary text-xs font-semibold tabular-nums">{formatMoney(sp.gia)}</span>}
                </span>
                {dangGui === sp.id && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
