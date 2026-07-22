import { Check, PackageSearch } from "lucide-react";
import { formatDate, formatMoney } from "@/lib/format";
import { ShippingBadge } from "@/lib/shipping-meta";
import type { ShippingStatusValue } from "@/lib/shipping-meta";
import { PhoneChip } from "@/components/phone-chip";
import { EmptyState } from "@/components/empty-state";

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
    <div className="border-border hc-row hc-glow flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border p-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium">{o.name}</span>
          {o.phone && <PhoneChip phone={o.phone} variant="plain" />}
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
      <EmptyState
        icon={PackageSearch}
        title="Chưa có đơn nào khớp bộ lọc"
        description={
          <>
            Bấm <b>Đồng bộ đơn Nhanh</b> để kéo đơn mới nhất từ Nhanh.vn.
          </>
        }
      />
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
