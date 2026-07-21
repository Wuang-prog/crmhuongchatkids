"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Inbox, LoaderCircle, UserRoundCheck, UserRoundPlus } from "lucide-react";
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
import { formatMoney, timeAgo } from "@/lib/format";
import { LeadQualityBadges } from "@/components/lead-quality-badges";
import type { DupSuspect } from "@/lib/lead-quality";

type QueueLead = {
  id: number;
  name: string;
  phone: string;
  product: string | null;
  qty: number | null;
  value: number | null;
  createdAt: string;
  returning: boolean;
  invalidPhone?: boolean;
  dupOf?: DupSuspect | null;
};

export function ReturningBadge() {
  return (
    <span className="bg-status-hen-lai/10 text-status-hen-lai border-status-hen-lai/30 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.05em] uppercase">
      Khách cũ
    </span>
  );
}

export function QueueClient({
  leads,
  telesales,
  currentUser,
}: {
  leads: QueueLead[];
  telesales: { id: number; displayName: string }[];
  // QL/admin đang xem — để "Nhận về tôi" (vừa quản vừa gọi)
  currentUser: { id: number; displayName: string };
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [telesaleId, setTelesaleId] = useState<string>("");
  const [pending, startTransition] = useTransition();

  const allChecked = leads.length > 0 && selected.size === leads.length;

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // targetId = id sale (chia) hoặc id chính mình (nhận về tôi)
  function assignTo(targetId: number, label: string, self: boolean) {
    if (selected.size === 0) return;
    startTransition(async () => {
      const res = await fetch("/api/leads/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: [...selected], telesaleId: targetId }),
      });
      if (res.ok) {
        const data = await res.json();
        toast.success(
          self
            ? `Đã nhận ${data.assigned} lead về bạn`
            : `Đã chia ${data.assigned} lead cho ${label}`,
        );
        setSelected(new Set());
        router.refresh();
      } else {
        const data = await res.json().catch(() => null);
        toast.error(`Thao tác thất bại (${data?.error ?? res.status})`);
      }
    });
  }

  function assign() {
    const target = telesales.find((t) => t.id === Number(telesaleId));
    if (!target) return;
    assignTo(target.id, target.displayName, false);
  }

  if (leads.length === 0) {
    return (
      <div className="border-border rounded-lg border border-dashed px-6 py-16 text-center">
        <span className="bg-primary/10 text-primary mx-auto flex size-14 items-center justify-center rounded-full">
          <Inbox className="size-7" aria-hidden />
        </span>
        <p className="mt-3 font-medium">Hàng chờ trống</p>
        <p className="text-muted-foreground mx-auto mt-1 max-w-sm text-sm">
          Lead mới từ landing sẽ tự xuất hiện ở đây. Kiểm tra URL webhook trong
          mục{" "}
          <Link href="/projects" className="text-primary underline-offset-2 hover:underline">
            Project &amp; webhook
          </Link>{" "}
          nếu chưa thấy lead về.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="bg-card border-border sticky top-14 z-10 -mx-1 mb-3 flex flex-wrap items-center gap-2 rounded-lg border p-2 shadow-sm">
        <label className="flex items-center gap-2 px-2 py-1 text-sm">
          <Checkbox
            checked={allChecked}
            onCheckedChange={() =>
              setSelected(
                allChecked ? new Set() : new Set(leads.map((l) => l.id)),
              )
            }
            aria-label="Chọn tất cả"
          />
          <span className="text-muted-foreground">
            Đã chọn <span className="text-foreground font-semibold">{selected.size}</span>
          </span>
        </label>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="pointer-coarse:h-11"
            onClick={() => assignTo(currentUser.id, currentUser.displayName, true)}
            disabled={pending || selected.size === 0}
            title="Gán lead đã chọn cho chính bạn để tự gọi"
          >
            {pending ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <UserRoundCheck />
            )}
            Nhận về tôi
          </Button>
          <Select value={telesaleId} onValueChange={setTelesaleId}>
            <SelectTrigger
              size="sm"
              className="min-w-36 pointer-coarse:h-11"
              aria-label="Chọn sale"
            >
              <SelectValue placeholder="Chọn sale" />
            </SelectTrigger>
            <SelectContent>
              {telesales.map((t) => (
                <SelectItem key={t.id} value={String(t.id)}>
                  {t.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            className="pointer-coarse:h-11"
            onClick={assign}
            disabled={pending || selected.size === 0 || !telesaleId}
          >
            {pending ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <UserRoundPlus />
            )}
            Chia {selected.size > 0 ? selected.size : ""} lead
          </Button>
        </div>
      </div>

      <ul className="space-y-2">
        {leads.map((l) => (
          <li key={l.id}>
            <label
              className="bg-card border-border hover:border-primary/40 flex cursor-pointer items-start gap-3 rounded-lg border p-3 shadow-xs transition-colors"
              style={{
                borderLeftColor: "var(--status-cho-chia)",
                borderLeftWidth: 3,
              }}
            >
              <Checkbox
                checked={selected.has(l.id)}
                onCheckedChange={() => toggle(l.id)}
                className="mt-0.5"
                aria-label={`Chọn ${l.name}`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium">{l.name}</span>
                  {l.returning && <ReturningBadge />}
                </div>
                <p className="text-foreground mt-0.5 font-mono text-sm font-medium tabular-nums">
                  {l.phone}
                </p>
                <LeadQualityBadges
                  invalidPhone={l.invalidPhone}
                  dupOf={l.dupOf}
                  className="mt-0.5"
                />
                <p className="text-muted-foreground mt-0.5 truncate text-sm">
                  {l.product ?? "—"}
                  {l.qty ? ` × ${l.qty}` : ""}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold tabular-nums">
                  {formatMoney(l.value)}
                </p>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {timeAgo(l.createdAt)}
                </p>
              </div>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
