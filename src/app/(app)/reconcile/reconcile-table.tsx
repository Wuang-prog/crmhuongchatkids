import { Check } from "lucide-react";
import { formatDate, formatMoney } from "@/lib/format";
import { ShippingBadge } from "@/lib/shipping-meta";
import type { ShippingStatusValue } from "@/lib/shipping-meta";

export type ReconcileOrder = {
  id: number;
  nhanhOrderId: string | null;
  name: string;
  phone: string;
  cod: number;
  status: ShippingStatusValue;
  isMock: boolean;
  createdAt: string;
  note: string | null; // "trạng thái Nhanh · sale · nguồn" (đơn đồng bộ từ Nhanh)
};

function Row({ o }: { o: ReconcileOrder }) {
  // ĐÃ NHẬN = đơn đã giao thành công (tự động, không đánh dấu tay).
  const received = o.status === "da_giao";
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
      {received && (
        <span className="text-status-chot flex shrink-0 items-center gap-1 text-sm font-medium">
          <Check className="size-4" aria-hidden />
          Đã nhận
        </span>
      )}
    </div>
  );
}

export function ReconcileTable({ orders }: { orders: ReconcileOrder[] }) {
  if (orders.length === 0) {
    return (
      <p className="text-muted-foreground border-border rounded-lg border border-dashed px-6 py-12 text-center text-sm">
        Chưa có đơn nào khớp bộ lọc. Bấm “Đồng bộ đơn Nhanh” để kéo đơn mới nhất.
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
