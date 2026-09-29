"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowBigUpDash, Check, LoaderCircle } from "lucide-react";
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
import { NhanHangTv } from "@/components/hang-thanh-vien-badge";
import { useDsHangTv } from "@/components/hang-tv-context";
import { hangThanhVien, timHangTv } from "@/lib/hang-thanh-vien";
import { cn } from "@/lib/utils";
import { nangHangThanhVien } from "./nang-hang-actions";

/**
 * NÚT NÂNG HẠNG THÀNH VIÊN — CHỈ ADMIN (trang render nút này khi user.role === "admin";
 * action kiểm lại quyền). Chỉ liệt kê hạng CAO HƠN hạng khách tự đạt theo tổng mua.
 */
export function NangHangButton({
  leadId,
  ten,
  tongMua,
  ghiDe,
  lyDo: lyDoCu,
}: {
  leadId: number;
  ten: string;
  tongMua: number;
  ghiDe: string | null;
  lyDo: string | null;
}) {
  const router = useRouter();
  const ds = useDsHangTv();
  const theoTien = hangThanhVien(tongMua, ds);
  const tay = timHangTv(ghiDe, ds);
  const coTheChon = ds.filter((h) => !theoTien || h.tu > theoTien.tu);
  const [open, setOpen] = useState(false);
  const [chon, setChon] = useState<string | null>(tay?.khoa ?? null);
  const [lyDo, setLyDo] = useState(lyDoCu ?? "");
  const [dang, start] = useTransition();

  function gui(khoa: string | null) {
    start(async () => {
      const r = await nangHangThanhVien({ leadId, khoa, lyDo });
      if (!r.ok) return void toast.error(r.loi);
      const h = timHangTv(khoa, ds);
      toast.success(h ? `${ten} → ${h.ten}` : `${ten} về hạng theo tổng mua`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-6 gap-1 rounded-full px-2 text-[11px] pointer-coarse:h-9"
          title="Nâng hạng thành viên (chỉ admin)"
        >
          <ArrowBigUpDash className="size-3.5" aria-hidden />
          {tay ? "Đổi hạng" : "Nâng hạng"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2">
            <ArrowBigUpDash className="size-5" aria-hidden /> Nâng hạng thành viên
          </DialogTitle>
          <DialogDescription>
            {ten} — theo tổng mua: {theoTien ? <b>{theoTien.ten}</b> : "chưa có hạng"}. Hạng nâng là
            mức SÀN: khách mua thêm vượt lên thì tự lên tiếp. Áp cho mọi hồ sơ cùng SĐT.
          </DialogDescription>
        </DialogHeader>

        {coTheChon.length === 0 ? (
          <p className="text-muted-foreground text-sm">Khách đã ở hạng cao nhất.</p>
        ) : (
          <ul className="space-y-1.5" role="radiogroup" aria-label="Chọn hạng">
            {coTheChon.map((h) => (
              <li key={h.khoa}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={chon === h.khoa}
                  onClick={() => setChon(h.khoa)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg border p-2.5 text-left text-sm transition-colors pointer-coarse:min-h-11",
                    chon === h.khoa ? "border-primary ring-primary/30 ring-2" : "border-border hover:bg-muted/50",
                  )}
                >
                  <NhanHangTv h={h} className="text-xs" />
                  <span className="text-muted-foreground text-xs">
                    từ {(h.tu / 1e6).toLocaleString("vi-VN")}tr · giảm {h.giam}%
                  </span>
                  {chon === h.khoa && <Check className="text-primary ml-auto size-4" />}
                </button>
              </li>
            ))}
          </ul>
        )}
        <label className="space-y-1 text-xs font-medium">
          Lý do (ghi vào nhật ký)
          <Input
            value={lyDo}
            onChange={(e) => setLyDo(e.target.value)}
            placeholder="vd: khách quen lâu năm, KOL, người nhà…"
            maxLength={300}
            className="h-9 pointer-coarse:h-11"
          />
        </label>

        <DialogFooter className="gap-2 sm:justify-between">
          {tay ? (
            <Button variant="ghost" onClick={() => gui(null)} disabled={dang} className="text-destructive">
              Bỏ nâng hạng
            </Button>
          ) : (
            <span />
          )}
          <Button onClick={() => chon && gui(chon)} disabled={dang || !chon || coTheChon.length === 0}>
            {dang && <LoaderCircle className="animate-spin" />}
            Lưu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
