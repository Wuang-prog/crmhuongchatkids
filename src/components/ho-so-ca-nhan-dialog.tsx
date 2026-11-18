"use client";

import { useEffect, useState, useTransition } from "react";
import { Eye, EyeOff, LoaderCircle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DateField } from "@/components/date-field";
import { formatDateTime } from "@/lib/format";
import { docHoSoCuaToi, luuHoSoCuaToi } from "@/app/(app)/account/actions";
import { DoiAnhDaiDien } from "@/components/doi-anh-dai-dien";

/**
 * HỒ SƠ CÁ NHÂN (23/10/2026 — chủ: "tạo cho các tài khoản sale profile ghi ngày tháng năm sinh, địa
 * chỉ, số cccd nhé (để sale điền vào)"). Mở từ menu tài khoản. Chỉ chính mình + admin xem.
 */
export function HoSoCaNhanDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [f, setF] = useState({ ngaySinh: "", diaChi: "", cccd: "" });
  const [capNhat, setCapNhat] = useState<string | null>(null);
  const [anh, setAnh] = useState<{ ten: string; anh: string | null } | null>(null);
  const [daTai, setDaTai] = useState(false);
  const [hien, setHien] = useState(false);
  const [dang, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    let huy = false;
    docHoSoCuaToi()
      .then((h) => {
        if (huy) return;
        setF({ ngaySinh: h.ngaySinh, diaChi: h.diaChi, cccd: h.cccd });
        setCapNhat(h.capNhat);
        setAnh({ ten: h.ten, anh: h.anh });
        setDaTai(true);
      })
      .catch(() => toast.error("Không tải được hồ sơ — thử lại."));
    return () => {
      huy = true;
    };
  }, [open]);

  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        onOpenChange(o);
        if (!o) {
          setDaTai(false);
          setHien(false);
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading">Hồ sơ cá nhân</DialogTitle>
          <DialogDescription className="flex items-start gap-1.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
            Ảnh đại diện cả công ty thấy. Ngày sinh, địa chỉ, CCCD chỉ bạn và admin xem được; số CCCD được mã hoá khi lưu.
          </DialogDescription>
        </DialogHeader>
        {!daTai ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <LoaderCircle className="size-4 animate-spin" aria-hidden /> Đang tải…
          </p>
        ) : (
          <>
          {/* Ảnh đại diện (18/11/2026) — lưu ngay khi chọn ảnh, không chờ nút Lưu hồ sơ. */}
          {anh && <DoiAnhDaiDien ten={anh.ten} anh={anh.anh} />}
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await luuHoSoCuaToi(f);
                if (!r.ok) return void toast.error(r.error);
                toast.success("Đã lưu hồ sơ cá nhân");
                onOpenChange(false);
              });
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="hs-ngay-sinh">Ngày tháng năm sinh</Label>
              <DateField id="hs-ngay-sinh" value={f.ngaySinh} onChange={(v) => setF((x) => ({ ...x, ngaySinh: v }))} max="2015-12-31" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hs-dia-chi">Địa chỉ</Label>
              <Textarea
                id="hs-dia-chi"
                value={f.diaChi}
                onChange={(e) => setF((x) => ({ ...x, diaChi: e.target.value }))}
                rows={2}
                maxLength={300}
                placeholder="Số nhà, đường, phường/xã, tỉnh/thành"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hs-cccd">Số CCCD</Label>
              <div className="flex gap-1.5">
                <Input
                  id="hs-cccd"
                  type={hien ? "text" : "password"}
                  value={f.cccd}
                  onChange={(e) => setF((x) => ({ ...x, cccd: e.target.value.replace(/[^\d ]/g, "").slice(0, 15) }))}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="12 số"
                />
                <Button type="button" variant="outline" size="icon" onClick={() => setHien((v) => !v)} aria-label={hien ? "Ẩn số CCCD" : "Hiện số CCCD"}>
                  {hien ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </Button>
              </div>
            </div>
            {capNhat && <p className="text-muted-foreground text-xs">Cập nhật lần cuối {formatDateTime(capNhat)}</p>}
            <DialogFooter>
              <Button type="submit" disabled={dang}>
                {dang && <LoaderCircle className="animate-spin" />}
                Lưu hồ sơ
              </Button>
            </DialogFooter>
          </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
