"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ghiChuNoiBoDon } from "./ghi-chu-noi-bo-action";

/** Ô "Ghi chú nội bộ" ghi thẳng vào đơn Nhanh (kho / đóng gói đọc, khách không thấy). */
export function GhiChuNoiBoDon({ leadId, orderId, maNhanh, hienTai }: { leadId: number; orderId: number; maNhanh: string; hienTai: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [noiDung, setNoiDung] = useState("");
  const luu = () =>
    start(async () => {
      const r = await ghiChuNoiBoDon({ leadId, orderId, noiDung });
      if (r.ok) {
        toast.success(`Đã ghi vào đơn Nhanh ${maNhanh}`);
        setNoiDung("");
        router.refresh();
      } else toast.error(r.loi);
    });
  return (
    <div className="space-y-1.5 border-t pt-3">
      <Label htmlFor="ghi-chu-noi-bo">
        Ghi chú nội bộ <span className="text-muted-foreground text-xs font-normal">· vào đơn Nhanh {maNhanh}, kho đọc, khách không thấy</span>
      </Label>
      {hienTai && <p className="bg-muted/50 text-muted-foreground rounded-md px-2 py-1.5 text-xs whitespace-pre-line">{hienTai}</p>}
      <Textarea
        id="ghi-chu-noi-bo"
        rows={2}
        maxLength={300}
        placeholder="vd: gói kỹ, gọi khách trước khi giao…"
        value={noiDung}
        onChange={(e) => setNoiDung(e.target.value)}
      />
      <Button variant="outline" onClick={luu} disabled={pending || !noiDung.trim()} className="h-10 w-full">
        {pending && <LoaderCircle className="animate-spin" />}
        Ghi vào đơn Nhanh
      </Button>
    </div>
  );
}
