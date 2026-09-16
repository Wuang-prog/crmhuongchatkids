"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, ChevronRight, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PhoneChip } from "@/components/phone-chip";
import { formatMoney } from "@/lib/format";
import { MAX_ASSIGN_BATCH } from "@/lib/resale-queue";

type ReassignLead = {
  id: number;
  name: string;
  phone: string;
  realValue: number | null;
};

/**
 * MỤC 17 — ĐẢO SỐ CHĂM SÓC giữa 2 tài khoản resale.
 * Chọn resale NGUỒN → nạp khách người đó đang giữ (API /api/leads/by-resale, THEO YÊU CẦU,
 * không phụ thuộc mẫu nạp sẵn) → tick khách → chuyển sang resale ĐÍCH.
 * Dùng lại API /api/leads/assign-resale (set resale_user_id, ghi activity giao_resale).
 */
export function ResaleReassignClient({
  resaleStaff,
}: {
  /** `holding` = số khách THẬT người đó đang giữ (đếm ở DB). */
  resaleStaff: { id: number; displayName: string; holding?: number }[];
}) {
  const router = useRouter();
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [ofFrom, setOfFrom] = useState<ReassignLead[]>([]);
  const [loadingFrom, setLoadingFrom] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [pending, startTransition] = useTransition();
  // Mỗi lần tải mang một số thứ tự; phản hồi về mà số đã cũ (QL bấm đổi người liên tục) thì
  // bỏ qua, tránh danh sách người trước ghi đè người sau (race).
  const reqIdRef = useRef(0);

  async function loadFrom(id: string) {
    setSelected(new Set());
    if (!id) {
      setOfFrom([]);
      setLoadingFrom(false);
      return;
    }
    const myReq = ++reqIdRef.current;
    setLoadingFrom(true);
    try {
      const r = await fetch(`/api/leads/by-resale?userId=${id}`);
      if (myReq !== reqIdRef.current) return; // đã có lần tải mới hơn
      if (!r.ok) throw new Error(String(r.status));
      const d = await r.json();
      if (myReq !== reqIdRef.current) return;
      setOfFrom(Array.isArray(d.leads) ? d.leads : []);
    } catch {
      if (myReq === reqIdRef.current) {
        setOfFrom([]);
        toast.error("Không tải được danh sách khách của người này.");
      }
    } finally {
      if (myReq === reqIdRef.current) setLoadingFrom(false);
    }
  }

  if (resaleStaff.length < 2) return null;
  const totalHolding = resaleStaff.reduce((s, st) => s + (st.holding ?? 0), 0);
  if (totalHolding === 0) return null;

  // "Chọn tất cả" phải nằm trong trần 1 lệnh chia (API by-resale đã cap 200, giữ slice
  // phòng hờ) — chọn quá trần rồi bấm là assign-resale trả 400 "too_many_leads".
  const pickable = ofFrom.slice(0, MAX_ASSIGN_BATCH);
  const allPicked = pickable.length > 0 && pickable.every((l) => selected.has(l.id));
  const toStaff = resaleStaff.find((s) => String(s.id) === toId);
  const countOf = (staffId: number) =>
    resaleStaff.find((s) => s.id === staffId)?.holding ?? 0;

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
        // Nạp lại danh sách nguồn (khách đã đảo biến mất; khách bị bỏ qua do race vẫn còn)
        // + refresh trang cho số holding trên 2 ô chọn cập nhật.
        void loadFrom(fromId);
        router.refresh();
      } else {
        toast.error(loiTiengViet(data?.error, res.status, "Chưa chuyển được"));
      }
    });
  }

  return (
    <details className="hc-panel group mb-3 p-2.5">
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
                void loadFrom(e.target.value);
              }}
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 min-w-40 rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 pointer-coarse:min-h-11"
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
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 min-w-40 rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 pointer-coarse:min-h-11"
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

        {fromId && loadingFrom && (
          <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
            Đang tải danh sách khách…
          </p>
        )}

        {fromId && !loadingFrom && ofFrom.length === 0 && (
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
                    allPicked ? new Set() : new Set(pickable.map((l) => l.id)),
                  )
                }
                aria-label="Chọn tất cả"
              />
              Chọn tất cả ({pickable.length})
            </label>
            {countOf(Number(fromId)) > ofFrom.length && (
              <p className="text-muted-foreground text-[11px]">
                Đang nạp {ofFrom.length}/{countOf(Number(fromId))} khách của người này —
                đảo xong mẻ này rồi tải lại trang để lấy tiếp.
              </p>
            )}
            <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {ofFrom.map((l) => (
                <li key={l.id}>
                  <label className="border-border/75 bg-card/72 hover:border-primary/40 flex cursor-pointer items-center gap-2.5 rounded-lg border p-2 shadow-[inset_0_1px_0_oklch(1_0_0/0.64)] transition-colors">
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
