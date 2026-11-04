"use client";

import { useEffect, useState, useTransition } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { luuGiaoDien } from "@/app/(app)/account/actions";
import { DS_GIAO_DIEN, giaoDienHtml, GIAO_DIEN_MAC_DINH, type GiaoDien } from "@/lib/giao-dien";
import { cn } from "@/lib/utils";

function ganLenTrang(id: string) {
  const v = giaoDienHtml(id);
  if (v) document.documentElement.dataset.giaoDien = v;
  else delete document.documentElement.dataset.giaoDien;
}

/**
 * Giữ <html data-giao-dien> đúng theo tài khoản khi chuyển trang không tải lại (đăng xuất rồi đăng nhập tài khoản
 * khác trên cùng tab). Lần tải đầu đã có thẻ <script> trong layout đặt sẵn để không nháy màu.
 */
export function ApDungGiaoDien({ id }: { id: string | null }) {
  useEffect(() => {
    ganLenTrang(id ?? GIAO_DIEN_MAC_DINH);
    return () => {
      delete document.documentElement.dataset.giaoDien;
    };
  }, [id]);
  return null;
}

/** Hình thu nhỏ của giao diện: thanh bên, nền, thẻ, nút chính, hoạ tiết. */
function XemTruoc({ g }: { g: GiaoDien }) {
  const m = g.xemTruoc;
  return (
    <span className="relative flex h-20 w-full overflow-hidden rounded-md border" style={{ background: m.nen, borderColor: m.vien }} aria-hidden>
      <span className="h-full w-1/4 shrink-0" style={{ background: m.sidebar }} />
      <span className="relative flex flex-1 flex-col gap-1.5 p-2">
        {g.hoaTiet && (
          <span
            className="absolute -top-1 -right-1 size-10 opacity-40"
            style={{ background: m.primary, maskImage: g.hoaTiet, WebkitMaskImage: g.hoaTiet, maskSize: "contain", WebkitMaskSize: "contain", maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat" }}
          />
        )}
        <span className="h-6 w-4/5 rounded border" style={{ background: m.the, borderColor: m.vien }} />
        <span className="h-3 w-1/2 rounded-sm" style={{ background: m.primary }} />
      </span>
    </span>
  );
}

/**
 * GIAO DIỆN CÁ NHÂN (05/11/2026): mở từ menu tài khoản, dưới Hồ sơ cá nhân. Bấm là đổi ngay trên màn hình và lưu theo
 * tài khoản (máy khác đăng nhập cũng thấy). Lưu lỗi thì trả về giao diện cũ.
 */
export function GiaoDienDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [dangChon, setDangChon] = useState(GIAO_DIEN_MAC_DINH);
  const [dangLuu, batDau] = useTransition();

  // Menu tài khoản mở bằng state nên `onOpenChange` không chạy lúc mở: đọc lại giao diện hiện tại ở đây.
  useEffect(() => {
    if (!open) return;
    const hienTai = document.documentElement.dataset.giaoDien ?? GIAO_DIEN_MAC_DINH;
    queueMicrotask(() => setDangChon(hienTai));
  }, [open]);

  function chon(g: GiaoDien) {
    if (g.id === dangChon) return;
    const cu = dangChon;
    setDangChon(g.id);
    ganLenTrang(g.id);
    batDau(async () => {
      const kq = await luuGiaoDien(g.id);
      if (kq.ok) {
        toast.success(`Đã đổi sang giao diện ${g.ten}`);
      } else {
        setDangChon(cu);
        ganLenTrang(cu);
        toast.error(kq.error);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Giao diện của bạn
            {dangLuu && <LoaderCircle className="size-4 animate-spin" aria-label="Đang lưu" />}
          </DialogTitle>
          <DialogDescription>
            Chọn màu theo chủ đề thiên nhiên. Chỉ đổi trên tài khoản của bạn, đăng nhập máy khác vẫn giữ. Màu trạng thái khách và đơn không đổi.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {DS_GIAO_DIEN.map((g) => {
            const chonNay = g.id === dangChon;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => chon(g)}
                aria-pressed={chonNay}
                className={cn(
                  "hc-press flex flex-col gap-1.5 rounded-lg border p-2 text-left transition-colors",
                  chonNay ? "border-primary ring-primary/30 bg-primary/5 ring-2" : "hover:bg-muted/60",
                )}
              >
                <XemTruoc g={g} />
                <span className="flex items-center justify-between gap-1 text-sm font-semibold">
                  {g.ten}
                  {chonNay && <Check className="text-primary size-4 shrink-0" aria-hidden />}
                </span>
                <span className="text-muted-foreground text-xs leading-snug">{g.moTa}</span>
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
