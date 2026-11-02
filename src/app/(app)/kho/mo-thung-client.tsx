"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, PackageOpen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { moThung } from "./actions";

type Cap = { thungId: number; thungTen: string; thungMa: string; goiTen: string; goiMa: string; soGoi: number | null };

/**
 * NÚT "MỞ THÙNG" (02/11/2026): chọn thùng (cặp thùng / gói lẻ theo mã X / X.G), số thùng → trừ thùng, cộng gói lẻ.
 * Số gói / thùng: cài sẵn; cặp chưa cài thì nhập; admin sửa được. Máy chủ kiểm lại (moThung).
 */
export function NutMoThung({ projectId, caps, laAdmin }: { projectId: number; caps: Cap[]; laAdmin: boolean }) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [thungId, setThungId] = useState<number>(caps[0]?.thungId ?? 0);
  const [soThung, setSoThung] = useState("1");
  const [soGoi, setSoGoi] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  const [dang, start] = useTransition();
  const cap = caps.find((c) => c.thungId === thungId);
  const n = Math.max(0, Math.trunc(Number(soThung)) || 0);
  const g = soGoi.trim() ? Math.max(0, Math.trunc(Number(soGoi)) || 0) : (cap?.soGoi ?? 0);
  const suaDuoc = !cap?.soGoi || laAdmin;

  if (!caps.length) return null;
  return (
    <Dialog
      open={mo}
      onOpenChange={(v: boolean) => {
        setMo(v);
        if (v) {
          setSoThung("1");
          setSoGoi("");
          setGhiChu("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="pointer-coarse:h-11">
          <PackageOpen className="size-4" aria-hidden /> Mở thùng
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading">Mở thùng bán gói lẻ</DialogTitle>
          <DialogDescription>Trừ số thùng đã mở, cộng số gói lẻ tương ứng vào tồn. Không ghi sang Nhanh.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="space-y-1">
            <Label htmlFor="mt-thung">Thùng</Label>
            <select
              id="mt-thung"
              value={thungId}
              onChange={(e) => {
                setThungId(Number(e.target.value));
                setSoGoi("");
              }}
              className="border-input bg-card h-10 w-full rounded-md border px-2 max-md:text-base"
            >
              {caps.map((c) => (
                <option key={c.thungId} value={c.thungId}>
                  {c.thungTen} ({c.thungMa}){c.soGoi ? ` · ${c.soGoi} gói/thùng` : " · chưa cài số gói"}
                </option>
              ))}
            </select>
            {cap && <p className="text-muted-foreground text-xs">Gói lẻ: {cap.goiTen} ({cap.goiMa})</p>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="mt-so">Số thùng mở</Label>
              <Input id="mt-so" inputMode="numeric" value={soThung} onChange={(e) => setSoThung(e.target.value)} className="h-10 tabular-nums max-md:text-base" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="mt-goi">Số gói / thùng</Label>
              <Input
                id="mt-goi"
                inputMode="numeric"
                value={soGoi}
                placeholder={cap?.soGoi ? String(cap.soGoi) : "vd 30"}
                disabled={!suaDuoc}
                onChange={(e) => setSoGoi(e.target.value)}
                className="h-10 tabular-nums max-md:text-base"
              />
            </div>
          </div>
          <Input value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} maxLength={150} placeholder="Ghi chú (không bắt buộc)" className="h-10 max-md:text-base" />
          {cap && n > 0 && g > 0 && (
            <p className="bg-muted/60 rounded-md p-2 tabular-nums">
              −{n} thùng <b>{cap.thungMa}</b> · +{n * g} gói <b>{cap.goiMa}</b>
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setMo(false)}>
            Thôi
          </Button>
          <Button
            disabled={dang || !cap || n < 1 || g < 1}
            onClick={() =>
              start(async () => {
                const r = await moThung({ projectId, thungId, soThung: n, soGoi: soGoi.trim() ? g : null, ghiChu });
                if (!r.ok) return void toast.error(r.loi);
                toast.success(`Đã mở ${n} thùng → +${r.tongGoi} gói ${r.goiMa}`);
                setMo(false);
                router.refresh();
              })
            }
          >
            {dang ? <LoaderCircle className="animate-spin" /> : <PackageOpen className="size-4" />} Xác nhận mở thùng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
