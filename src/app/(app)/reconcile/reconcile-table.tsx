"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { ShippingBadge } from "@/lib/shipping-meta";
import type { ShippingStatusValue } from "@/lib/shipping-meta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/date-field";

export type ReconcileOrder = {
  id: number;
  nhanhOrderId: string | null;
  name: string;
  phone: string;
  cod: number;
  status: ShippingStatusValue;
  isMock: boolean;
  createdAt: string;
  codPaid: boolean;
  codPaidAt: string | null;
  note: string | null; // "trạng thái Nhanh · sale · nguồn" (đơn đồng bộ từ Nhanh)
};

function todayInput(): string {
  return new Date().toISOString().slice(0, 10);
}

function Row({ o }: { o: ReconcileOrder }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [date, setDate] = useState(todayInput());

  function mark(paid: boolean) {
    startTransition(async () => {
      const res = await fetch(`/api/shipping-orders/${o.id}/cod`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paid,
          paidAt:
            paid && date
              ? new Date(`${date}T12:00:00+07:00`).toISOString()
              : undefined,
        }),
      });
      if (res.ok) {
        toast.success(paid ? "Đã đánh dấu nhận COD" : "Đã bỏ đánh dấu");
        router.refresh();
      } else {
        const d = await res.json().catch(() => null);
        toast.error(`Thất bại (${d?.error ?? res.status})`);
      }
    });
  }

  return (
    <div className="border-border flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border p-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium">{o.name}</span>
          <span className="text-foreground font-mono text-xs font-medium tabular-nums">
            {o.phone}
          </span>
          <ShippingBadge status={o.status} mock={o.isMock} />
        </div>
        <p className="text-muted-foreground mt-0.5 text-xs">
          COD <span className="text-foreground font-semibold">{formatMoney(o.cod)}</span>
          {" · "}tạo {formatDate(o.createdAt)}
          {o.nhanhOrderId && ` · ${o.nhanhOrderId}`}
        </p>
        {o.note && (
          <p className="text-muted-foreground mt-0.5 truncate text-[11px]">{o.note}</p>
        )}
      </div>
      <div className="flex items-center gap-2">
        {o.codPaid ? (
          <>
            <span className="text-status-chot flex items-center gap-1 text-sm font-medium">
              <Check className="size-4" aria-hidden />
              Đã nhận
              {o.codPaidAt && (
                <span className="text-muted-foreground font-normal">
                  · {formatDateTime(o.codPaidAt)}
                </span>
              )}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-8"
              onClick={() => mark(false)}
              disabled={pending}
            >
              {pending ? <LoaderCircle className="animate-spin" /> : <Undo2 />}
              Bỏ
            </Button>
          </>
        ) : (
          <>
            <DateField
              value={date}
              onChange={setDate}
              className="w-36"
            />
            <Button
              size="sm"
              className="h-8"
              onClick={() => mark(true)}
              disabled={pending}
            >
              {pending ? <LoaderCircle className="animate-spin" /> : <Check />}
              Đã nhận
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

export function ReconcileTable({ orders }: { orders: ReconcileOrder[] }) {
  if (orders.length === 0) {
    return (
      <p className="text-muted-foreground border-border rounded-lg border border-dashed px-6 py-12 text-center text-sm">
        Không có đơn COD nào khớp bộ lọc.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {orders.map((o) => (
        <Row key={o.id} o={o} />
      ))}
    </div>
  );
}
