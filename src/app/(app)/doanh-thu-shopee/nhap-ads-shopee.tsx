"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Megaphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { docSoTien } from "@/lib/doc-so-tien";
import { formatMoney } from "@/lib/format";
import { themChiPhi } from "@/app/(app)/chi-phi/actions";

/**
 * NHẬP CHI PHÍ ADS SHOPEE ngay trên trang Doanh thu Shopee (22/10/2026). Ghi vào sổ chi phí loại
 * "Quảng cáo Shopee" (cùng chỗ /chi-phi) — Nhanh không có tiền quảng cáo Shopee.
 */
export function NhapAdsShopee({ projectId, homNay }: { projectId: number; homNay: string }) {
  const router = useRouter();
  const [ngay, setNgay] = useState(homNay);
  const [soTien, setSoTien] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  const [dang, start] = useTransition();
  const doc = soTien.trim() ? docSoTien(soTien) : null;
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await themChiPhi({ projectId, ngay, loai: "ads_shopee", soTien, ghiChu: ghiChu || "Ads Shopee" });
          if (!r.ok) return void toast.error(r.error);
          toast.success("Đã lưu chi phí ads Shopee");
          setSoTien("");
          setGhiChu("");
          router.refresh();
        });
      }}
    >
      <label className="text-xs font-medium">
        Ngày
        <Input type="date" value={ngay} onChange={(e) => setNgay(e.target.value)} className="h-9 w-40 pointer-coarse:h-11" required />
      </label>
      <label className="text-xs font-medium">
        Số tiền ads
        <Input
          value={soTien}
          onChange={(e) => setSoTien(e.target.value)}
          placeholder="vd 350k · 1,2tr"
          inputMode="decimal"
          className="h-9 w-40 pointer-coarse:h-11"
          required
        />
      </label>
      <label className="min-w-40 flex-1 text-xs font-medium">
        Ghi chú
        <Input value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} placeholder="vd Shopee Ads ngày 21/10" maxLength={200} className="h-9 pointer-coarse:h-11" />
      </label>
      <Button type="submit" size="sm" disabled={dang || doc == null} className="h-9 pointer-coarse:h-11">
        {dang ? <LoaderCircle className="animate-spin" /> : <Megaphone className="size-4" />} Lưu{doc != null ? ` ${formatMoney(doc)}` : ""}
      </Button>
    </form>
  );
}
