"use client";

import { useState, useTransition } from "react";
import { CircleCheck, IdCard, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDateTime } from "@/lib/format";
import { docHoSoNhanVien } from "./actions";

export type CoHoSo = { ngaySinh: boolean; diaChi: boolean; cccd: boolean };

const ngayVn = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");

/** Ô "Hồ sơ" ở bảng tài khoản (23/10/2026, chỉ admin): đủ / thiếu mục nào + nút xem chi tiết. */
export function OHoSo({ userId, co }: { userId: number; co: CoHoSo }) {
  const [open, setOpen] = useState(false);
  const [dl, setDl] = useState<{ ten: string; ngaySinh: string; diaChi: string; cccd: string; capNhat: string | null } | null>(null);
  const [dang, start] = useTransition();
  const thieu = [!co.ngaySinh && "ngày sinh", !co.diaChi && "địa chỉ", !co.cccd && "CCCD"].filter(Boolean) as string[];
  const chuaGi = thieu.length === 3;

  return (
    <>
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded px-1 text-xs hover:underline"
        title="Xem hồ sơ cá nhân"
        onClick={() =>
          start(async () => {
            const r = await docHoSoNhanVien(userId);
            if (!r.ok) return void toast.error(r.error);
            setDl(r);
            setOpen(true);
          })
        }
      >
        {dang ? (
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
        ) : thieu.length === 0 ? (
          <CircleCheck className="size-3.5 text-emerald-600" aria-hidden />
        ) : (
          <IdCard className="text-muted-foreground size-3.5" aria-hidden />
        )}
        <span className={thieu.length === 0 ? "text-emerald-700 dark:text-emerald-400" : chuaGi ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400"}>
          {thieu.length === 0 ? "Đủ" : chuaGi ? "Chưa điền" : `Thiếu ${thieu.join(", ")}`}
        </span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading">Hồ sơ cá nhân · {dl?.ten}</DialogTitle>
            <DialogDescription>Nhân viên tự điền ở menu tài khoản → “Hồ sơ cá nhân”. Chỉ admin xem được.</DialogDescription>
          </DialogHeader>
          {dl && (
            <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Ngày sinh</dt>
              <dd>{ngayVn(dl.ngaySinh)}</dd>
              <dt className="text-muted-foreground">Địa chỉ</dt>
              <dd className="whitespace-pre-wrap">{dl.diaChi || "—"}</dd>
              <dt className="text-muted-foreground">Số CCCD</dt>
              <dd className="font-mono tabular-nums">{dl.cccd || "—"}</dd>
              <dt className="text-muted-foreground">Cập nhật</dt>
              <dd className="text-muted-foreground text-xs">{dl.capNhat ? formatDateTime(dl.capNhat) : "chưa điền lần nào"}</dd>
            </dl>
          )}
          <Button variant="outline" onClick={() => setOpen(false)}>
            Đóng
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
