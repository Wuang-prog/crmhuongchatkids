"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  LoaderCircle,
  Lock,
  Pencil,
  Plus,
  Repeat2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { formatDate, formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type ResaleOrderRow = {
  id: number;
  value: number;
  note: string | null;
  closedAt: string;
  capiSent: boolean;
  createdByName: string | null;
};

function todayInput(): string {
  return new Date().toISOString().slice(0, 10);
}

export function ResaleOrderPanel({
  leadId,
  orders,
  canWrite,
  isAdmin,
}: {
  leadId: number;
  orders: ResaleOrderRow[];
  canWrite: boolean; // resale chủ lead / ql / admin — tạo & sửa/xóa đơn CHƯA bắn CAPI
  isAdmin: boolean; // admin — sửa/xóa cả đơn ĐÃ bắn CAPI
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ResaleOrderRow | null>(null);
  const [delTarget, setDelTarget] = useState<ResaleOrderRow | null>(null);
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayInput());

  const total = orders.reduce((s, o) => s + o.value, 0);

  function openCreate() {
    setEditing(null);
    setValue("");
    setNote("");
    setDate(todayInput());
    setOpen(true);
  }
  function openEdit(o: ResaleOrderRow) {
    setEditing(o);
    setValue(String(o.value));
    setNote(o.note ?? "");
    setDate(o.closedAt.slice(0, 10));
    setOpen(true);
  }

  function submit() {
    const v = Number(value.replace(/\D/g, ""));
    if (!Number.isInteger(v) || v <= 0) {
      toast.error("Nhập giá trị đơn tái mua (> 0).");
      return;
    }
    startTransition(async () => {
      const res = editing
        ? await fetch(`/api/resale-orders/${editing.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ value: v, note }),
          })
        : await fetch(`/api/leads/${leadId}/resale-order`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              value: v,
              note,
              closedAt: date
                ? new Date(`${date}T12:00:00+07:00`).toISOString()
                : undefined,
            }),
          });
      if (res.ok) {
        toast.success(editing ? "Đã sửa đơn tái mua" : "Đã ghi đơn tái mua");
        setOpen(false);
        router.refresh();
      } else {
        const d = await res.json().catch(() => null);
        toast.error(`Thất bại (${d?.error ?? res.status})`);
      }
    });
  }

  function confirmDelete() {
    if (!delTarget) return;
    startTransition(async () => {
      const res = await fetch(`/api/resale-orders/${delTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        toast.success("Đã xóa đơn tái mua");
        setDelTarget(null);
        router.refresh();
      } else {
        const d = await res.json().catch(() => null);
        toast.error(`Xóa thất bại (${d?.error ?? res.status})`);
      }
    });
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="font-heading flex items-center gap-1.5 text-sm">
          <Repeat2 className="text-status-len-don size-4" aria-hidden />
          Đơn tái mua
          {orders.length > 0 && (
            <span className="text-muted-foreground font-normal">
              · {orders.length} đơn · {formatMoney(total)}
            </span>
          )}
        </CardTitle>
        {canWrite && (
          <Button size="sm" variant="outline" onClick={openCreate}>
            <Plus />
            Ghi đơn
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-2">
        {orders.length === 0 && (
          <p className="text-muted-foreground py-2 text-center text-sm">
            Chưa có đơn tái mua. Khi up thêm được đơn, bấm “Ghi đơn”.
          </p>
        )}
        {orders.map((o) => {
          const editable = isAdmin || (canWrite && !o.capiSent);
          return (
            <div
              key={o.id}
              className="border-border rounded-md border p-2.5 text-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold tabular-nums">
                  {formatMoney(o.value)}
                </span>
                <div className="flex items-center gap-1">
                  {o.capiSent ? (
                    <span className="bg-status-chot/10 text-status-chot inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium">
                      <BadgeCheck className="size-3" aria-hidden />
                      Đã gửi Meta
                    </span>
                  ) : (
                    <span className="text-muted-foreground bg-muted inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px]">
                      <LoaderCircle className="size-3" aria-hidden />
                      Đang gửi CAPI…
                    </span>
                  )}
                  {editable ? (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        onClick={() => openEdit(o)}
                        aria-label="Sửa đơn"
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:text-destructive size-7"
                        onClick={() => setDelTarget(o)}
                        aria-label="Xóa đơn"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </>
                  ) : (
                    o.capiSent && (
                      <Lock
                        className="text-muted-foreground/50 size-3.5"
                        aria-label="Khóa sau khi bắn CAPI"
                      />
                    )
                  )}
                </div>
              </div>
              <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 text-xs">
                <span>{formatDate(o.closedAt)}</span>
                {o.createdByName && <span>bởi {o.createdByName}</span>}
              </div>
              {o.note && (
                <p className="text-muted-foreground mt-1 text-xs italic">
                  {o.note}
                </p>
              )}
            </div>
          );
        })}
      </CardContent>

      {/* Dialog tạo/sửa */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-heading">
              {editing ? "Sửa đơn tái mua" : "Ghi đơn tái mua"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="ro-value">Giá trị đơn (₫)</Label>
              <Input
                id="ro-value"
                inputMode="numeric"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="vd: 350000"
              />
            </div>
            {!editing && (
              <div className="space-y-1.5">
                <Label htmlFor="ro-date">Ngày chốt</Label>
                <Input
                  id="ro-date"
                  type="date"
                  lang="vi-VN"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="ro-note">Ghi chú</Label>
              <Textarea
                id="ro-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="vd: mua thêm hộp 2, khách hài lòng…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Hủy
            </Button>
            <Button onClick={submit} disabled={pending}>
              {pending && <LoaderCircle className="animate-spin" />}
              {editing ? "Lưu" : "Ghi đơn"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm xóa */}
      <Dialog
        open={!!delTarget}
        onOpenChange={(o: boolean) => !o && setDelTarget(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-heading">Xóa đơn tái mua?</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm">
            Xóa đơn <b>{delTarget && formatMoney(delTarget.value)}</b>.
            {delTarget?.capiSent &&
              " Đơn đã bắn CAPI — Meta vẫn giữ event đã gửi (không thu hồi được)."}
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDelTarget(null)}
              disabled={pending}
            >
              Hủy
            </Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={pending}>
              {pending && <LoaderCircle className="animate-spin" />}
              Xóa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
