"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HeartHandshake, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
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

type UnassignedLead = {
  id: number;
  name: string;
  phone: string;
  realValue: number | null;
  closedAt: string;
  resaleNote?: string | null;
  nhanhImport?: boolean;
  /** Giao hàng trong 3 ngày gần đây — khách MỚI nhận, chia sớm kẻo nguội (mục 22). */
  freshDelivered?: boolean;
};

export function ResaleAssignClient({
  leads,
  resaleStaff,
}: {
  leads: UnassignedLead[];
  resaleStaff: { id: number; displayName: string }[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [staffId, setStaffId] = useState<string>("");
  const [pending, startTransition] = useTransition();

  if (leads.length === 0) return null;

  const allShown = leads.length > 0 && leads.every((l) => selected.has(l.id));
  const toggleAll = () =>
    setSelected((prev) => {
      if (leads.every((l) => prev.has(l.id))) return new Set();
      return new Set(leads.map((l) => l.id));
    });

  function assign() {
    const staff = resaleStaff.find((s) => s.id === Number(staffId));
    if (!staff || selected.size === 0) return;
    startTransition(async () => {
      const res = await fetch("/api/leads/assign-resale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadIds: [...selected],
          resaleUserId: staff.id,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        toast.success(`Đã giao ${data.assigned} số cho ${staff.displayName}`);
        setSelected(new Set());
        router.refresh();
      } else {
        toast.error(`Giao thất bại (${data?.error ?? res.status})`);
      }
    });
  }

  return (
    <section>
      <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
        <HeartHandshake className="text-status-len-don size-4" aria-hidden />
        Chưa gán resale ({leads.length})
      </h2>
      <div className="bg-card border-border mb-2 flex flex-wrap items-center gap-2 rounded-lg border p-2">
        <label className="flex cursor-pointer items-center gap-1.5 px-1 text-sm pointer-coarse:min-h-11">
          <Checkbox
            checked={allShown}
            onCheckedChange={toggleAll}
            aria-label="Chọn tất cả đang hiện"
          />
          <span className="text-muted-foreground">Chọn tất cả</span>
        </label>
        <span className="text-muted-foreground px-1 text-sm">
          Đã chọn{" "}
          <span className="text-foreground font-semibold">{selected.size}</span>
        </span>
        <div className="ml-auto flex items-center gap-2">
          <Select value={staffId} onValueChange={setStaffId}>
            <SelectTrigger size="sm" className="min-w-32" aria-label="Chọn resale">
              <SelectValue placeholder="Chọn resale" />
            </SelectTrigger>
            <SelectContent>
              {resaleStaff.map((s) => (
                <SelectItem key={s.id} value={String(s.id)}>
                  {s.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            className="pointer-coarse:h-11"
            onClick={assign}
            disabled={pending || selected.size === 0 || !staffId}
          >
            {pending ? <LoaderCircle className="animate-spin" /> : <HeartHandshake />}
            Giao số
          </Button>
        </div>
      </div>
      <ul className="space-y-2">
        {leads.map((l) => (
          <li key={l.id}>
            <label className="bg-card border-border hover:border-primary/40 flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors">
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
                {l.phone && <PhoneChip phone={l.phone} variant="plain" />}
                {l.resaleNote && (
                  <p className="text-muted-foreground mt-0.5 line-clamp-2 text-xs">
                    {l.resaleNote}
                  </p>
                )}
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold tabular-nums">
                  {formatMoney(l.realValue)}
                </p>
                <p className="text-muted-foreground text-xs">
                  chốt {timeAgo(l.closedAt)}
                </p>
              </div>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
