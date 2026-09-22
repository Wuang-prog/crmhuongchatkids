"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LoaderCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PhoneChip } from "@/components/phone-chip";
import { formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  addWholesaleAction,
  removeWholesaleAction,
  suaKhachSiAction,
  type WholesaleActionState,
} from "./actions";

export type KhachSiRow = {
  id: number;
  phone: string;
  tenGoi: string | null;
  tenLead: string | null;
  note: string | null;
  leadId: number | null;
  soLead: number;
  soDon: number;
  soDonThang: number;
  doanhSo: number;
  dangXuLy: number;
  donGanNhat: string | null;
  soNgayChuaMua: number | null;
  nguoiThem: string | null;
  createdAt: string;
};

const TRANG_THAI_DAU: WholesaleActionState = {};

/** Ô thêm khách sỉ — gấp lại khi đã có danh sách để bảng lên đầu. */
export function ThemKhachSiForm({ moSan }: { moSan: boolean }) {
  const [state, action, pending] = useActionState(
    addWholesaleAction,
    TRANG_THAI_DAU,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) {
      toast.success(state.ok);
      formRef.current?.reset();
    }
    if (state.error) toast.error(state.error);
  }, [state]);

  return (
    <details open={moSan} className="hc-panel group">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-semibold select-none">
        <Plus className="text-primary size-4" aria-hidden />
        Thêm khách sỉ
        <span className="text-muted-foreground text-xs font-normal">
          — dán một hay nhiều SĐT
        </span>
      </summary>
      <form ref={formRef} action={action} className="space-y-3 border-t p-3">
        <div className="space-y-1.5">
          <Label htmlFor="phones">Số điện thoại</Label>
          <textarea
            id="phones"
            name="phones"
            rows={3}
            required
            placeholder={
              "Mỗi dòng 1 số, hoặc ngăn bằng dấu phẩy.\n0978554786\n0844126688"
            }
            className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 w-full rounded-md border px-3 py-2 font-mono text-base focus-visible:ring-2 focus-visible:outline-none md:text-sm"
          />
          <p className="text-muted-foreground text-xs">
            Số thêm vào đây <b>biến mất khỏi mọi màn</b> của telesale, sale,
            CSKH và quản lý — kể cả tìm kiếm, hàng chờ, chia chăm sóc và file
            CSV. Khách nhắn page hay có đơn Nhanh mới cũng tự ẩn. Chỉ admin còn
            thấy.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="name">Tên gọi (không bắt buộc)</Label>
            <Input
              id="name"
              name="name"
              placeholder="VD: Chị Lan – sỉ Hà Nội"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="note">Ghi chú (không bắt buộc)</Label>
            <Input
              id="note"
              name="note"
              placeholder="VD: chị Mai chăm trực tiếp"
            />
          </div>
        </div>
        <Button
          type="submit"
          disabled={pending}
          className="pointer-coarse:h-11"
        >
          {pending ? <LoaderCircle className="animate-spin" /> : <Plus />}
          Thêm vào khách sỉ
        </Button>
      </form>
    </details>
  );
}

export function KhachSiTable({
  rows,
  lauChuaMuaNgay,
}: {
  rows: KhachSiRow[];
  lauChuaMuaNgay: number;
}) {
  const [delState, delAction, deleting] = useActionState(
    removeWholesaleAction,
    TRANG_THAI_DAU,
  );
  const [dangSua, setDangSua] = useState<KhachSiRow | null>(null);

  useEffect(() => {
    if (delState.ok) toast.success(delState.ok);
    if (delState.error) toast.error(delState.error);
  }, [delState]);

  return (
    <>
      <div className="overflow-x-auto">
        <Table className="min-w-[56rem]">
          <TableHeader>
            <TableRow>
              <TableHead>Khách</TableHead>
              <TableHead>SĐT</TableHead>
              <TableHead className="text-right">Đơn</TableHead>
              <TableHead className="text-right">Tiền đã giao</TableHead>
              <TableHead>Đơn gần nhất</TableHead>
              <TableHead>Ghi chú</TableHead>
              <TableHead className="w-20" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const ten = r.tenGoi ?? r.tenLead ?? "—";
              const lau =
                r.soDon > 0 && (r.soNgayChuaMua ?? 0) > lauChuaMuaNgay;
              return (
                <TableRow key={r.id}>
                  <TableCell className="max-w-[16rem]">
                    {r.leadId ? (
                      <Link
                        href={`/lead/${r.leadId}`}
                        className="block truncate font-medium hover:underline"
                        title="Mở hồ sơ khách"
                      >
                        {ten}
                      </Link>
                    ) : (
                      <span className="block truncate font-medium">{ten}</span>
                    )}
                    <span className="text-muted-foreground block truncate text-xs">
                      {r.tenGoi && r.tenLead && r.tenLead !== r.tenGoi
                        ? `${r.tenLead} · `
                        : ""}
                      {r.soLead === 0
                        ? "chưa có hồ sơ trong CRM"
                        : r.soLead > 1
                          ? `${r.soLead} hồ sơ`
                          : ""}
                    </span>
                  </TableCell>
                  <TableCell>
                    <PhoneChip phone={r.phone} variant="plain" />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.soDon}
                    {r.soDonThang > 0 && (
                      <span className="text-muted-foreground block text-xs">
                        {r.soDonThang} tháng này
                      </span>
                    )}
                    {r.dangXuLy > 0 && (
                      <span className="text-primary block text-xs font-medium">
                        {r.dangXuLy} chưa giao xong
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
                    {formatMoney(r.doanhSo)}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {r.donGanNhat ? (
                      <>
                        {formatDate(r.donGanNhat)}
                        <span
                          className={cn(
                            "block text-xs",
                            lau
                              ? "text-status-bo font-semibold"
                              : "text-muted-foreground",
                          )}
                        >
                          {r.soNgayChuaMua === 0
                            ? "hôm nay"
                            : `${r.soNgayChuaMua} ngày trước`}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground text-xs">
                        chưa có đơn
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground max-w-[16rem] text-sm">
                    <span className="line-clamp-2">{r.note ?? "—"}</span>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        onClick={() => setDangSua(r)}
                        aria-label={`Sửa tên, ghi chú của ${r.phone}`}
                        title="Sửa tên gọi / ghi chú"
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <form
                        action={delAction}
                        onSubmit={(e) => {
                          if (
                            !window.confirm(
                              `Bỏ ${r.phone} khỏi khách sỉ?\n\nKhách này sẽ HIỆN LẠI với telesale, sale và CSKH.`,
                            )
                          )
                            e.preventDefault();
                        }}
                      >
                        <input type="hidden" name="phone" value={r.phone} />
                        <Button
                          type="submit"
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          disabled={deleting}
                          aria-label={`Bỏ ${r.phone} khỏi khách sỉ`}
                          title="Bỏ khỏi khách sỉ (khách hiện lại với nhân viên)"
                        >
                          <Trash2 className="text-destructive size-4" />
                        </Button>
                      </form>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <SuaKhachSiDialog dong={dangSua} onClose={() => setDangSua(null)} />
    </>
  );
}

function SuaKhachSiDialog({
  dong,
  onClose,
}: {
  dong: KhachSiRow | null;
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState(
    suaKhachSiAction,
    TRANG_THAI_DAU,
  );
  const daXuLy = useRef<WholesaleActionState | null>(null);

  useEffect(() => {
    if (state === daXuLy.current) return;
    daXuLy.current = state;
    if (state.ok) {
      toast.success(state.ok);
      onClose();
    }
    if (state.error) toast.error(state.error);
  }, [state, onClose]);

  return (
    <Dialog open={dong != null} onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sửa khách sỉ</DialogTitle>
          <DialogDescription>
            {dong?.phone} — chỉ đổi tên gọi và ghi chú, không ảnh hưởng việc ẩn.
          </DialogDescription>
        </DialogHeader>
        {dong && (
          <form key={dong.id} action={action} className="space-y-3">
            <input type="hidden" name="id" value={dong.id} />
            <div className="space-y-1.5">
              <Label htmlFor="sua-name">Tên gọi</Label>
              <Input
                id="sua-name"
                name="name"
                defaultValue={dong.tenGoi ?? ""}
                placeholder={dong.tenLead ?? "VD: Chị Lan – sỉ Hà Nội"}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sua-note">Ghi chú</Label>
              <textarea
                id="sua-note"
                name="note"
                rows={3}
                defaultValue={dong.note ?? ""}
                className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 w-full rounded-md border px-3 py-2 text-base focus-visible:ring-2 focus-visible:outline-none md:text-sm"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Huỷ
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <LoaderCircle className="animate-spin" />}
                Lưu
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
