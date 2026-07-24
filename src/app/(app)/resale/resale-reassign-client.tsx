"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, ChevronRight, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PhoneChip } from "@/components/phone-chip";
import { formatMoney } from "@/lib/format";

type AssignedLead = {
  id: number;
  name: string;
  phone: string;
  realValue: number | null;
  resaleUserId: number;
};

/**
 * MỤC 17 — ĐẢO SỐ CHĂM SÓC giữa 2 tài khoản resale.
 * Chọn resale NGUỒN → tick khách (hoặc chọn tất cả) → chuyển sang resale ĐÍCH.
 * Dùng lại API /api/leads/assign-resale (nó set resale_user_id, ghi activity giao_resale).
 * Gói trong <details> để không chiếm chỗ khi không dùng.
 */
export function ResaleReassignClient({
  leads,
  resaleStaff,
}: {
  leads: AssignedLead[];
  resaleStaff: { id: number; displayName: string }[];
}) {
  const router = useRouter();
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [pending, startTransition] = useTransition();

  if (resaleStaff.length < 2 || leads.length === 0) return null;

  const ofFrom = fromId
    ? leads.filter((l) => String(l.resaleUserId) === fromId)
    : [];
  const allPicked = ofFrom.length > 0 && ofFrom.every((l) => selected.has(l.id));
  const toStaff = resaleStaff.find((s) => String(s.id) === toId);

  // Đếm số mỗi người đang giữ — để QL biết cân tải trước khi đảo.
  const countOf = (staffId: number) =>
    leads.filter((l) => l.resaleUserId === staffId).length;

  function move() {
    if (!toStaff || selected.size === 0) return;
    startTransition(async () => {
      const res = await fetch("/api/leads/assign-resale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadIds: [...selected],
          resaleUserId: toStaff.id,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        toast.success(
          `Đã chuyển ${data.assigned} khách sang ${toStaff.displayName}`,
        );
        setSelected(new Set());
        router.refresh();
      } else {
        toast.error(`Chuyển thất bại (${data?.error ?? res.status})`);
      }
    });
  }

  return (
    <details className="group bg-card border-border mb-3 rounded-lg border p-2.5">
      <summary className="marker:content-none flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold select-none">
        <ChevronRight
          className="text-muted-foreground size-4 shrink-0 transition-transform duration-150 group-open:rotate-90"
          aria-hidden
        />
        <ArrowRightLeft className="text-primary size-4" aria-hidden />
        Đảo số chăm sóc giữa nhân viên
      </summary>

      <div className="mt-3 space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-muted-foreground text-[11px]">Từ resale</span>
            <select
              value={fromId}
              onChange={(e) => {
                setFromId(e.target.value);
                setSelected(new Set());
              }}
              className="border-input bg-background h-9 min-w-40 rounded-md border px-2 text-sm pointer-coarse:min-h-11"
            >
              <option value="">— chọn —</option>
              {resaleStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.displayName} ({countOf(s.id)})
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-muted-foreground text-[11px]">Sang resale</span>
            <select
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              className="border-input bg-background h-9 min-w-40 rounded-md border px-2 text-sm pointer-coarse:min-h-11"
            >
              <option value="">— chọn —</option>
              {resaleStaff
                .filter((s) => String(s.id) !== fromId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName} ({countOf(s.id)})
                  </option>
                ))}
            </select>
          </label>
          <Button
            className="pointer-coarse:h-11"
            onClick={move}
            disabled={pending || selected.size === 0 || !toStaff}
          >
            {pending ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <ArrowRightLeft />
            )}
            Chuyển {selected.size > 0 ? selected.size : ""}
          </Button>
        </div>

        {fromId && ofFrom.length === 0 && (
          <p className="text-muted-foreground text-sm">
            Nhân viên này chưa giữ khách nào.
          </p>
        )}

        {ofFrom.length > 0 && (
          <>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={allPicked}
                onCheckedChange={() =>
                  setSelected(
                    allPicked ? new Set() : new Set(ofFrom.map((l) => l.id)),
                  )
                }
                aria-label="Chọn tất cả"
              />
              Chọn tất cả ({ofFrom.length})
            </label>
            <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {ofFrom.map((l) => (
                <li key={l.id}>
                  <label className="border-border hover:border-primary/40 flex cursor-pointer items-center gap-2.5 rounded-md border p-2 transition-colors">
                    <Checkbox
                      checked={selected.has(l.id)}
                      onCheckedChange={() =>
                        setSelected((prev) => {
                          const n = new Set(prev);
                          if (n.has(l.id)) n.delete(l.id);
                          else n.add(l.id);
                          return n;
                        })
                      }
                      aria-label={`Chọn ${l.name}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {l.name}
                      </span>
                      {l.phone && <PhoneChip phone={l.phone} variant="plain" />}
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">
                      {formatMoney(l.realValue)}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  );
}
