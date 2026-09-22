"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  HeartHandshake,
  LoaderCircle,
  Package,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PhoneChip } from "@/components/phone-chip";
import { formatMoney, timeAgo } from "@/lib/format";
import { MAX_ASSIGN_BATCH } from "@/lib/resale-queue";
import type { HangKhach } from "@/lib/hang-khach";
import { HangKhachBadge } from "@/components/hang-khach-badge";

type UnassignedLead = {
  id: number;
  /** Tên khách ĐÃ tách khỏi mã import (cs05.40.08.cskh KH:Quý Tống → Quý Tống). */
  name: string;
  /** Mã import Sheet cũ, hiện nhỏ bên dưới để đối chiếu. */
  code: string | null;
  phone: string;
  realValue: number | null;
  closedAt: string;
  deliveredAt: string | null;
  /** Số đơn khách đã mua (gom theo SĐT — 1 khách = 1 lead + n vận đơn). */
  nOrders: number;
  /** Tổng COD mọi đơn của khách. */
  totalCod: number;
  /** Hạng khách (cột cache, cron đêm) — null khi chưa tính. */
  hangKhach?: HangKhach | null;
  resaleNote?: string | null;
  nhanhImport?: boolean;
  /** Giao hàng trong 3 ngày gần đây — khách MỚI nhận, chia sớm kẻo nguội (mục 22). */
  freshDelivered?: boolean;
};

type Staff = {
  id: number;
  displayName: string;
  roleLabel: string;
  /** Đang giữ bao nhiêu khách chăm sóc — để QL không dồn cho người quá tải. */
  holding: number;
};

/**
 * CHIA KHÁCH CŨ CHO RESALE — HÀNG LOẠT.
 * Tick từng khách trên trang, hoặc "Chọn tất cả kết quả lọc" (server đã cắt sẵn đúng
 * trần 200/lệnh). Bấm "Chia số" → hiện XEM TRƯỚC "sẽ chia N khách cho X" rồi mới ghi.
 */
export function ResaleAssignClient({
  leads,
  batchIds,
  queueTotal,
  page,
  totalPages,
  resaleStaff,
}: {
  leads: UnassignedLead[];
  batchIds: number[];
  queueTotal: number;
  page: number;
  totalPages: number;
  resaleStaff: Staff[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [staffId, setStaffId] = useState<string>("");
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  const staff = resaleStaff.find((s) => s.id === Number(staffId));

  if (leads.length === 0) {
    return (
      <p className="hc-panel text-muted-foreground p-4 text-sm">
        Không có khách nào khớp bộ lọc hàng chờ.
      </p>
    );
  }

  const allShown = leads.every((l) => selected.has(l.id));
  const toggleAll = () =>
    setSelected((prev) =>
      leads.every((l) => prev.has(l.id))
        ? new Set()
        : new Set(leads.map((l) => l.id)),
    );

  /** Chọn TOÀN BỘ tệp lọc — server đã cắt đúng trần 1 lệnh, nên không bao giờ vượt 200. */
  const selectFiltered = () => setSelected(new Set(batchIds));

  function assign() {
    if (!staff || selected.size === 0) return;
    startTransition(async () => {
      const res = await fetch("/api/leads/assign-resale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadIds: [...selected],
          resaleUserId: staff.id,
          // Hàng chờ: KHÔNG cướp khách người khác vừa chia trong lúc trang đang mở.
          onlyUnassigned: true,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        const skipped = Number(data?.skipped ?? 0);
        toast.success(
          `Đã chia ${data.assigned} khách cho ${staff.displayName}` +
            (skipped > 0
              ? ` · bỏ qua ${skipped} khách (người khác vừa chia trước)`
              : ""),
        );
        setSelected(new Set());
        setConfirming(false);
        router.refresh();
      } else {
        toast.error(data?.message ?? loiTiengViet(data?.error, res.status, "Chưa chia được"));
      }
    });
  }

  const canSelectAllFiltered = batchIds.length > leads.length;

  return (
    <section>
      <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
        <HeartHandshake className="text-status-len-don size-4" aria-hidden />
        Chưa gán resale — trang {page}/{totalPages}
      </h2>

      <div className="hc-panel mb-2 p-2">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex cursor-pointer items-center gap-1.5 px-1 text-sm pointer-coarse:min-h-11">
            <Checkbox
              checked={allShown}
              onCheckedChange={toggleAll}
              aria-label="Chọn tất cả khách đang hiện"
            />
            <span className="text-muted-foreground">
              Cả trang ({leads.length})
            </span>
          </label>
          {canSelectAllFiltered && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 pointer-coarse:min-h-11"
              onClick={selectFiltered}
            >
              Chọn tất cả kết quả lọc ({batchIds.length})
            </Button>
          )}
          <span className="text-muted-foreground px-1 text-sm">
            Đã chọn{" "}
            <span className="text-foreground font-semibold tabular-nums">
              {selected.size}
            </span>
          </span>
          {selected.size > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8"
              onClick={() => setSelected(new Set())}
            >
              Bỏ chọn
            </Button>
          )}
          <div className="ml-auto flex items-center gap-2">
            <Select value={staffId} onValueChange={setStaffId}>
              <SelectTrigger size="sm" className="min-w-44" aria-label="Chọn người nhận">
                <SelectValue placeholder="Chọn người nhận" />
              </SelectTrigger>
              <SelectContent>
                {resaleStaff.map((s) => (
                  <SelectItem key={s.id} value={String(s.id)}>
                    {s.displayName} · {s.roleLabel} · đang giữ {s.holding}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              className="pointer-coarse:h-11"
              onClick={() => setConfirming(true)}
              disabled={pending || selected.size === 0 || !staff || confirming}
            >
              <HeartHandshake />
              Chia số
            </Button>
          </div>
        </div>

        {canSelectAllFiltered && queueTotal > batchIds.length && (
          <p className="text-muted-foreground mt-1.5 px-1 text-[11px]">
            Bộ lọc đang khớp {queueTotal.toLocaleString("vi-VN")} khách — mỗi lệnh chia
            tối đa {MAX_ASSIGN_BATCH}, hãy chia thành nhiều đợt.
          </p>
        )}

        {/* XEM TRƯỚC trước khi ghi — chia 200 khách là việc khó lùi. */}
        {confirming && staff && (
          <div className="border-accent-warm/40 bg-accent-warm/8 mt-2 rounded-lg border p-3 shadow-[inset_0_1px_0_oklch(1_0_0/0.72)]">
            <p className="flex items-start gap-2 text-sm">
              <TriangleAlert className="text-accent-warm mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                Sẽ chia <b className="tabular-nums">{selected.size}</b> khách cho{" "}
                <b>{staff.displayName}</b> ({staff.roleLabel}) — người này đang giữ{" "}
                <b className="tabular-nums">{staff.holding}</b> khách, sau khi chia còn{" "}
                <b className="tabular-nums">{staff.holding + selected.size}</b>.
              </span>
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" onClick={assign} disabled={pending}>
                {pending ? <LoaderCircle className="animate-spin" /> : <HeartHandshake />}
                Xác nhận chia {selected.size}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setConfirming(false)}
                disabled={pending}
              >
                Huỷ
              </Button>
            </div>
          </div>
        )}
      </div>

      <ul className="space-y-2">
        {leads.map((l) => (
          <li key={l.id}>
            <label className="hc-panel hc-lift hover:border-primary/40 flex cursor-pointer items-center gap-3 p-3 transition-colors">
              <Checkbox
                checked={selected.has(l.id)}
                onCheckedChange={() =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (next.has(l.id)) next.delete(l.id);
                    else next.add(l.id);
                    return next;
                  })
                }
                aria-label={`Chọn ${l.name}`}
              />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
                  {l.name}
                  <HangKhachBadge hang={l.hangKhach} />
                  {l.nOrders >= 2 && (
                    <span className="bg-primary/15 text-primary inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold">
                      <Package className="size-3" aria-hidden />
                      {l.nOrders} đơn
                    </span>
                  )}
                  {l.freshDelivered && (
                    <span className="bg-accent-warm/15 text-accent-warm rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase">
                      Mới giao
                    </span>
                  )}
                  {l.nhanhImport && (
                    <span className="bg-status-len-don/15 text-status-len-don rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase">
                      Nhanh
                    </span>
                  )}
                </p>
                {l.code && (
                  <span className="text-muted-foreground font-mono text-[10px]">
                    {l.code}
                  </span>
                )}
                {l.phone && <PhoneChip phone={l.phone} variant="plain" />}
                {l.resaleNote && (
                  <p className="text-muted-foreground mt-0.5 line-clamp-2 text-xs">
                    {l.resaleNote}
                  </p>
                )}
              </div>
              <div className="shrink-0 text-right">
                {/* Khách mua nhiều lần: hiện TÍCH LUỸ (tổng COD mọi đơn) — đây mới là
                    giá trị thật của khách cũ; real_value chỉ là đơn ĐẦU. */}
                <p className="text-sm font-semibold tabular-nums">
                  {formatMoney(
                    l.nOrders >= 2 && l.totalCod > 0 ? l.totalCod : l.realValue,
                  )}
                </p>
                <p className="text-muted-foreground text-xs">
                  {l.nOrders >= 2 && l.totalCod > 0 ? "tích luỹ · " : ""}
                  {l.deliveredAt
                    ? `giao ${timeAgo(l.deliveredAt)}`
                    : `chốt ${timeAgo(l.closedAt)}`}
                </p>
              </div>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
