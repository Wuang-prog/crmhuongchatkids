"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, UserRoundPen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { docSoTien } from "@/lib/doc-so-tien";
import { formatMoney } from "@/lib/format";
import { ganUpsale } from "./actions";

const oNhap = "border-input bg-card h-9 w-full rounded-lg border px-2 text-sm outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 pointer-coarse:h-11";

/** Admin gán / đổi / bỏ doanh thu upsale của một đơn (16/11/2026). Gợi ý số tiền = phần chênh so với đơn web khi chưa có upsale. */
export function GanUpsale({
  orderId,
  ma,
  tienHang,
  goiY,
  hienTai,
  nhanVien,
}: {
  orderId: number;
  ma: string;
  tienHang: number;
  goiY: number;
  hienTai: { nguoiId: number | null; soTien: number };
  nhanVien: { id: number; ten: string; vaiTro: string }[];
}) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [nguoi, setNguoi] = useState(hienTai.nguoiId ? String(hienTai.nguoiId) : "");
  const [soTien, setSoTien] = useState(String(hienTai.soTien || goiY || ""));
  const [dang, start] = useTransition();
  const doc = soTien.trim() ? docSoTien(soTien) : null;
  const luu = () =>
    start(async () => {
      const r = await ganUpsale({ orderId, nguoiId: nguoi ? Number(nguoi) : null, soTien: doc ?? 0 });
      if (!r.ok) return void toast.error(r.loi);
      toast.success(nguoi ? `Đã gán upsale đơn ${ma}` : `Đã bỏ upsale đơn ${ma}`);
      setMo(false);
      router.refresh();
    });
  return (
    <Dialog open={mo} onOpenChange={setMo}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-7 px-2 text-xs pointer-coarse:h-9">
          <UserRoundPen className="size-3.5" /> {hienTai.soTien > 0 ? "Đổi" : "Gán upsale"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Doanh thu upsale đơn {ma}</DialogTitle>
          <DialogDescription>
            Tiền hàng đơn {formatMoney(tienHang)}. Phần upsale tính cho nhân viên chọn dưới đây và nguồn &quot;Upsale (đơn web)&quot;; phần còn lại tính
            nguồn Web. Không đổi gì trên Nhanh.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <label className="block space-y-1 text-xs">
            <span className="text-muted-foreground font-semibold">Nhân viên CSKH / Resale</span>
            <select className={oNhap} value={nguoi} onChange={(e) => setNguoi(e.target.value)}>
              <option value="">— Không upsale (cả đơn là hàng web) —</option>
              {nhanVien.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.ten} · {n.vaiTro}
                </option>
              ))}
            </select>
          </label>
          {nguoi && (
            <label className="block space-y-1 text-xs">
              <span className="text-muted-foreground font-semibold">Số tiền upsale (sau chiết khấu)</span>
              <input className={oNhap} value={soTien} onChange={(e) => setSoTien(e.target.value)} placeholder="vd 350000 · 350k" inputMode="decimal" />
              <span className="text-muted-foreground">
                {doc != null ? `= ${formatMoney(doc)}` : "Không đọc được số"}
                {goiY > 0 ? ` · chênh so với đơn web: ${formatMoney(goiY)}` : ""}
              </span>
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setMo(false)}>
            Thôi
          </Button>
          <Button disabled={dang || (Boolean(nguoi) && (doc == null || doc <= 0))} onClick={luu}>
            {dang && <LoaderCircle className="animate-spin" />} Lưu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
