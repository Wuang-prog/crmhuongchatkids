"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Combine, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { formatDateTime, formatMoney } from "@/lib/format";
import { ghepDonWeb } from "./actions";

/** Admin chọn các đơn web mà đơn Nhanh này gộp (16/11/2026 — khách đặt web nhiều lần, sale lên một đơn). */
export function GhepDonWeb({
  orderId,
  ma,
  tienHang,
  dangGhep,
  ungVien,
}: {
  orderId: number;
  ma: string;
  tienHang: number;
  dangGhep: number[];
  ungVien: { leadId: number; ma: string; luc: string; tienHang: number | null; daGhepVaoDonKhac: string | null }[];
}) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [chon, setChon] = useState<number[]>(dangGhep);
  const [dang, start] = useTransition();
  const tong = ungVien.filter((w) => chon.includes(w.leadId)).reduce((t, w) => t + (w.tienHang ?? 0), 0);
  const luu = () =>
    start(async () => {
      const r = await ghepDonWeb({ orderId, leadIds: chon });
      if (!r.ok) return void toast.error(r.loi);
      toast.success(`Đã ghép đơn ${ma}`);
      setMo(false);
      router.refresh();
    });
  return (
    <Dialog open={mo} onOpenChange={(o: boolean) => {
        setMo(o);
        if (o) setChon(dangGhep);
      }}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs pointer-coarse:h-9">
          <Combine className="size-3.5" /> Ghép đơn web
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Đơn Nhanh {ma} gồm những đơn web nào?</DialogTitle>
          <DialogDescription>
            Khách đặt web nhiều lần mà sale gộp thành một đơn Nhanh: tích đủ các đơn web. Đơn web đang ghép vào đơn Nhanh khác sẽ chuyển sang đơn này.
            Bỏ tích hết = ghép lại theo SĐT như cũ.
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-1.5">
          {ungVien.map((w) => (
            <li key={w.leadId}>
              <label className="hover:bg-muted/50 flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1 size-4"
                  checked={chon.includes(w.leadId)}
                  onChange={(e) => setChon((c) => (e.target.checked ? [...c, w.leadId] : c.filter((x) => x !== w.leadId)))}
                />
                <span className="min-w-0 flex-1">
                  <span className="font-mono text-xs font-semibold">{w.ma || `#${w.leadId}`}</span> · đặt {formatDateTime(w.luc)}
                  <span className="block tabular-nums">Tiền hàng {w.tienHang == null ? "—" : formatMoney(w.tienHang)}</span>
                  {w.daGhepVaoDonKhac && <span className="block text-xs text-amber-700 dark:text-amber-300">đang ghép vào đơn {w.daGhepVaoDonKhac}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <p className="text-sm tabular-nums">
          Σ đơn web đã chọn {formatMoney(tong)} · đơn Nhanh {formatMoney(tienHang)} · chênh{" "}
          <b className={tienHang - tong < 0 ? "text-destructive" : ""}>
            {tienHang - tong >= 0 ? "+" : ""}
            {formatMoney(tienHang - tong)}
          </b>
        </p>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setMo(false)}>
            Thôi
          </Button>
          <Button disabled={dang} onClick={luu}>
            {dang && <LoaderCircle className="animate-spin" />} Lưu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
