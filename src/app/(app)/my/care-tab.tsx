"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarClock, HeartHandshake } from "lucide-react";
import { STATUS_META, StatusBadge, type LeadStatusValue } from "@/lib/status-meta";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  vnEndOfToday,
} from "@/lib/format";
import { DateField } from "@/components/date-field";
import { PhoneChip } from "@/components/phone-chip";
import { EmptyState } from "@/components/empty-state";

export type CareLead = {
  id: number;
  name: string;
  phone: string;
  status: LeadStatusValue;
  value: number | null;
  realValue: number | null;
  closedAt: string | null;
  deliveredAt: string | null;
  resaleNextAt: string | null;
  resaleNote: string | null;
  createdAt: string;
};

function CareRow({ lead, highlight }: { lead: CareLead; highlight?: boolean }) {
  return (
    <Link
      // ?from=my-care → trang chi tiết hiện thanh "← Trước · Tiếp →" để chăm xong
      // nhảy nhanh sang khách kế, không phải quay lại danh sách.
      href={`/lead/${lead.id}?from=my-care`}
      className="bg-card border-border hover:border-primary/40 focus-visible:ring-ring/40 hc-lift block h-full rounded-lg border p-3 shadow-xs transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11"
      style={{
        borderLeftColor: `var(${STATUS_META[lead.status].cssVar})`,
        borderLeftWidth: 3,
        ...(highlight
          ? {
              backgroundColor:
                "color-mix(in oklab, var(--accent-warm) 7%, var(--card))",
            }
          : {}),
      }}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold tracking-tight">{lead.name}</span>
        <StatusBadge status={lead.status} />
      </div>
      <PhoneChip phone={lead.phone} variant="chip" className="mt-1 text-sm" />
      <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs tabular-nums">
        <span>Chốt: {formatMoney(lead.realValue ?? lead.value)}</span>
        <span>Giao: {formatDate(lead.deliveredAt)}</span>
        {lead.resaleNextAt && (
          <span className={highlight ? "text-accent-warm font-medium" : undefined}>
            <CalendarClock className="mr-0.5 inline size-3" aria-hidden />
            Chăm: {formatDateTime(lead.resaleNextAt)}
          </span>
        )}
      </div>
      {lead.resaleNote && (
        <p className="text-muted-foreground mt-1 truncate text-xs">
          {lead.resaleNote}
        </p>
      )}
    </Link>
  );
}

export function CareTab({ careLeads }: { careLeads: CareLead[] }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [dfrom, setDfrom] = useState("");
  const [dto, setDto] = useState("");

  // "Hôm nay" theo giờ VN (không theo tz trình duyệt)
  const endToday = useMemo(() => vnEndOfToday().getTime(), []);

  const dueToday = careLeads.filter(
    (l) => l.resaleNextAt && new Date(l.resaleNextAt).getTime() <= endToday,
  );
  const dueIds = new Set(dueToday.map((l) => l.id));

  const rest = careLeads.filter((l) => {
    if (dueIds.has(l.id)) return false;
    const created = new Date(l.createdAt).getTime();
    if (from && created < new Date(`${from}T00:00:00+07:00`).getTime()) return false;
    if (to && created > new Date(`${to}T23:59:59+07:00`).getTime()) return false;
    if (dfrom || dto) {
      if (!l.deliveredAt) return false;
      const del = new Date(l.deliveredAt).getTime();
      if (dfrom && del < new Date(`${dfrom}T00:00:00+07:00`).getTime()) return false;
      if (dto && del > new Date(`${dto}T23:59:59+07:00`).getTime()) return false;
    }
    return true;
  });

  if (careLeads.length === 0) {
    return (
      <EmptyState
        icon={HeartHandshake}
        title="Chưa có khách cần chăm sóc"
        description="Khi bạn chốt một lead, khách đó tự xuất hiện ở đây để chăm sau bán."
      />
    );
  }

  return (
    <div className="space-y-4">
      {dueToday.length > 0 && (
        <section>
          <h2 className="text-accent-warm mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <CalendarClock className="size-4" aria-hidden />
            Hôm nay cần chăm ({dueToday.length})
          </h2>
          <div className="hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
            {dueToday.map((l) => (
              <CareRow key={l.id} lead={l} highlight />
            ))}
          </div>
        </section>
      )}

      <section>
        {/* Lọc theo ngày GẤP GỌN (mặc định đóng) — để danh sách khách hiện ngay khi mở,
            không bị 4 ô ngày đẩy xuống dưới nếp gấp trên mobile. */}
        <details className="mb-3">
          <summary className="text-muted-foreground flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium select-none">
            <CalendarClock className="size-3.5" aria-hidden />
            Lọc theo ngày
            {(from || to || dfrom || dto) && (
              <span className="bg-accent-warm/15 text-accent-warm rounded px-1.5 text-[11px]">
                đang lọc
              </span>
            )}
          </summary>
          <div className="bg-card border-border mt-2 grid grid-cols-2 items-end gap-2 rounded-lg border p-3 sm:grid-cols-4">
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">Tạo từ</span>
              <DateField value={from} onChange={setFrom} className="w-full" />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">đến</span>
              <DateField value={to} onChange={setTo} className="w-full" />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">Giao từ</span>
              <DateField value={dfrom} onChange={setDfrom} className="w-full" />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">đến</span>
              <DateField value={dto} onChange={setDto} className="w-full" />
            </label>
          </div>
        </details>
        <div className="hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
          {rest.map((l) => (
            <CareRow key={l.id} lead={l} />
          ))}
          {rest.length === 0 && (
            <p className="text-muted-foreground col-span-full py-6 text-center text-sm">
              Không có khách nào khớp bộ lọc.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
