import Link from "next/link";
import { CalendarClock, HeartHandshake, PhoneCall, Search, SearchX } from "lucide-react";
import { CareTaskList } from "@/components/care-task-list";
import type { ViecChamDoc } from "@/lib/viec-cham-doc";
import { STATUS_META, StatusBadge, type LeadStatusValue } from "@/lib/status-meta";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { PhoneChip } from "@/components/phone-chip";
import { CallButton } from "@/components/call-button";
import { EmptyState } from "@/components/empty-state";
import { DateField } from "@/components/date-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type CareLead = {
  id: number;
  name: string;
  phone: string;
  status: LeadStatusValue;
  value: number | null;
  realValue: number | null;
  closedAt: string | null;
  deliveredAt: string | null;
  /** Ngày ĐƯỢC CHIA số (resale_assigned_at) — CSKH lọc theo đợt nhận. */
  resaleAssignedAt: string | null;
  resaleNextAt: string | null;
  resaleNote: string | null;
  /** Ghi chú TAY gần nhất (note/chăm sóc) từ nhật ký. */
  lastNote: string | null;
  createdAt: string;
};

function CareRow({ lead, highlight }: { lead: CareLead; highlight?: boolean }) {
  return (
    // Nút gọi đứng NGOÀI <Link> (không lồng <a> trong <a>) — chăm sóc sau bán cũng là
    // việc gọi điện, bấm gọi ngay trên danh sách thay vì mở thêm 1 trang.
    <div className="flex h-full items-stretch gap-2">
    <Link
      // ?from=my-care → trang chi tiết hiện thanh "← Trước · Tiếp →" để chăm xong
      // nhảy nhanh sang khách kế, không phải quay lại danh sách.
      href={`/lead/${lead.id}?from=my-care`}
      className="bg-card border-border hover:border-primary/40 focus-visible:ring-ring/40 hc-lift block h-full min-w-0 flex-1 rounded-lg border p-3 shadow-xs transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11"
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
        {lead.resaleAssignedAt && (
          <span>Giao số: {formatDate(lead.resaleAssignedAt)}</span>
        )}
        {lead.resaleNextAt && (
          <span className={highlight ? "text-accent-warm font-medium" : undefined}>
            <CalendarClock className="mr-0.5 inline size-3" aria-hidden />
            Chăm: {formatDateTime(lead.resaleNextAt)}
          </span>
        )}
      </div>
      {/* Ghi chú TAY gần nhất từ nhật ký (ưu tiên) — fallback resale_note (lịch sử mua). */}
      {(lead.lastNote || lead.resaleNote) && (
        <p className="text-muted-foreground mt-1 truncate text-xs">
          {lead.lastNote ?? lead.resaleNote}
        </p>
      )}
    </Link>
      <CallButton
        leadId={lead.id}
        phone={lead.phone}
        size="icon"
        className="size-12 shrink-0 self-start rounded-full"
      />
    </div>
  );
}

const GRID = "hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]";

/**
 * Tab CHĂM SÓC — server-driven để KHÔNG mất khách khi 1 resale giữ hàng nghìn số:
 * - `due`: khách đến hẹn hôm nay (query riêng ở server) — LUÔN đủ, đây là việc mỗi ngày.
 * - `list`: khách gần nhất (hoặc kết quả tìm) — có trần, hiện rõ "đang xem X/Y" để không
 *   cắt dữ liệu im lặng.
 * - Ô tìm SĐT/tên chạy SERVER (form GET) → tra được bất kỳ khách nào, không phải render
 *   cả nghìn card.
 */
export function CareTab({
  viecCham = [],
  due,
  list,
  total,
  search,
  dateFrom,
  dateTo,
  month,
  byMonth = [],
}: {
  /** Việc chăm tự sinh ở mốc 3/5/7/15/30 ngày sau giao hàng (bảng care_tasks). */
  viecCham?: ViecChamDoc[];
  due: CareLead[];
  list: CareLead[];
  total: number;
  search?: string;
  /** Lọc theo NGÀY GIAO SỐ đang áp ("YYYY-MM-DD") — hiển thị lại trong form. */
  dateFrom?: string;
  dateTo?: string;
  /** Tháng khách NHẬN HÀNG đang lọc ("YYYY-MM"). */
  month?: string;
  /** Danh sách tháng kèm số khách — để chọn tháng thấy luôn còn bao nhiêu người. */
  byMonth?: { mon: string; n: number }[];
}) {
  const searching = Boolean(search && search.trim()) || Boolean(dateFrom || dateTo);

  // Có việc chăm thì KHÔNG hiện màn rỗng: người chăm chưa được giao khách nào vẫn
  // phải thấy khách chưa ai nhận, nếu không việc sinh ra rồi nằm im không ai thấy.
  if (total === 0 && !searching && viecCham.length === 0) {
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
      {viecCham.length > 0 && !searching && (
        <section>
          <h2 className="text-accent-warm mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <PhoneCall className="size-4" aria-hidden />
            Lịch chăm sau giao hàng ({viecCham.length})
          </h2>
          <p className="text-muted-foreground mb-2 text-xs">
            Tự nổi lên ở mốc 3 · 5 · 7 · 15 · 30 ngày kể từ ngày giao thành công. Gọi
            xong bấm <b>Đã gọi</b> để mốc sau còn hiện đúng.
          </p>
          <CareTaskList rows={viecCham} />
        </section>
      )}

      {due.length > 0 && !searching && (
        <section>
          <h2 className="text-accent-warm mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <CalendarClock className="size-4" aria-hidden />
            Hôm nay cần chăm ({due.length})
          </h2>
          <div className={GRID}>
            {due.map((l) => (
              <CareRow key={l.id} lead={l} highlight />
            ))}
          </div>
        </section>
      )}

      <section>
        {/* Tìm SĐT/tên + lọc theo NGÀY GIAO SỐ (đợt được chia) — server-side, resale giữ
            hàng nghìn số vẫn tra được. tab=care ẩn để reload vẫn ở đúng tab. */}
        <form method="GET" className="mb-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="tab" value="care" />
          <Input
            name="cq"
            defaultValue={search ?? ""}
            placeholder="Tìm SĐT / tên khách…"
            className="h-9 max-w-xs pointer-coarse:h-11"
          />
          {/* THÁNG KHÁCH NHẬN HÀNG — 11/08/2026 người chăm sóc cần "lọc số theo tháng
              để gọi, như tài khoản QL nhìn được". Màn QL (/resale) có sẵn ô này nhưng
              chỉ admin/QL vào được. Dùng ngày khách NHẬN HÀNG chứ không dùng ngày được
              chia số: khách mua tháng nào mới là mốc có nghĩa khi gọi lại. */}
          {byMonth.length > 0 && (
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">Tháng nhận hàng</span>
              <select
                name="cmon"
                defaultValue={month ?? ""}
                className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
              >
                <option value="">
                  Mọi tháng ({byMonth.reduce((s, m) => s + m.n, 0).toLocaleString("vi-VN")})
                </option>
                {byMonth.map((m) => (
                  <option key={m.mon} value={m.mon}>
                    {m.mon.slice(5, 7)}/{m.mon.slice(0, 4)} ({m.n.toLocaleString("vi-VN")})
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-[11px]">Giao số từ</span>
            <DateField name="cdf" defaultValue={dateFrom ?? ""} className="w-[140px]" />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-[11px]">đến</span>
            <DateField name="cdt" defaultValue={dateTo ?? ""} className="w-[140px]" />
          </label>
          <Button type="submit" size="sm" className="h-9 pointer-coarse:h-11">
            <Search className="size-4" />
            Lọc
          </Button>
          {searching && (
            <Button asChild variant="ghost" size="sm" className="h-9 pointer-coarse:h-11">
              <Link href="/my?tab=care">Xóa lọc</Link>
            </Button>
          )}
        </form>

        <h2 className="mb-2 text-sm font-semibold">
          {searching
            ? `Kết quả lọc (${list.length})`
            : `Danh sách chăm sóc (${total.toLocaleString("vi-VN")})`}
        </h2>

        {list.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title={searching ? "Không tìm thấy khách nào" : "Không có khách nào"}
            description={
              searching
                ? "Thử SĐT hoặc tên khác. Chỉ tìm trong khách bạn đang chăm."
                : "Chưa có khách chăm sóc."
            }
          />
        ) : (
          <>
            <div className={GRID}>
              {list.map((l) => (
                <CareRow key={l.id} lead={l} />
              ))}
            </div>
            {!searching && total > list.length && (
              <p className="text-muted-foreground mt-3 text-center text-xs">
                Đang xem {list.length} khách gần nhất / tổng{" "}
                {total.toLocaleString("vi-VN")}. Dùng ô tìm để tra khách cũ hơn.
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
