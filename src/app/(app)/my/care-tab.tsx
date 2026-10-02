import Link from "next/link";
import {
  CalendarClock,
  HeartHandshake,
  PhoneCall,
  Search,
  SearchX,
} from "lucide-react";
import { CareTaskList } from "@/components/care-task-list";
import type { ViecChamDoc } from "@/lib/viec-cham-doc";
import {
  STATUS_META,
  StatusBadge,
  type LeadStatusValue,
} from "@/lib/status-meta";
import { formatDate, formatDateTime, formatMoney, timeAgo } from "@/lib/format";
import { PhoneChip } from "@/components/phone-chip";
import { splitImportCode } from "@/lib/resale-queue";
import { CallButton } from "@/components/call-button";
import { EmptyState } from "@/components/empty-state";
import { DateField } from "@/components/date-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NHAN_SAN } from "@/lib/nhan-khach";
import type { KetQuaHang } from "@/lib/hang-khach";
import { HangKhachBadge } from "@/components/hang-khach-badge";
import { HangThanhVienBadge } from "@/components/hang-thanh-vien-badge";

/** Tóm tắt đơn của khách — dựng từ lib/ho-so-khach.ts (đơn GIAO THÀNH CÔNG + hạng). */
export type TomTatDonCard = {
  soDon: number;
  tongTien: number;
  soDonHong: number;
  ganNhat: string | null;
  sanPham: string[];
  hang: KetQuaHang;
};

export type CareLead = {
  id: number;
  /** Tổng đã mua (cùng SĐT) — hạng thành viên (29/09/2026). */
  tongMua: number;
  hangTvGhiDe: string | null;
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
  /** Lần CHĂM/GỌI/GHI gần nhất — để biết khách này bao lâu chưa ai đụng. */
  lastAt: string | null;
  /** Thẻ khách (cùng bộ với hộp thư). */
  nhan: string[];
  createdAt: string;
};

function CareRow({
  lead,
  highlight,
  don,
  qs,
}: {
  lead: CareLead;
  highlight?: boolean;
  /** Đơn đã mua của khách — CSKH cần biết trước khi bấm gọi. */
  don?: TomTatDonCard;
  /** Bộ lọc đang xem — mang sang trang khách để thanh Trước/Tiếp chạy đúng tập. */
  qs?: string;
}) {
  return (
    // Nút gọi đứng NGOÀI <Link> (không lồng <a> trong <a>) — chăm sóc sau bán cũng là
    // việc gọi điện, bấm gọi ngay trên danh sách thay vì mở thêm 1 trang.
    <div className="flex h-full items-stretch gap-2">
      <Link
        // ?from=my-care → trang chi tiết hiện thanh "← Trước · Tiếp →" để chăm xong
        // nhảy nhanh sang khách kế, không phải quay lại danh sách.
        href={`/lead/${lead.id}?from=my-care${qs ? `&${qs}` : ""}`}
        className="hc-panel hc-lift hover:border-primary/40 focus-visible:ring-ring/35 block h-full min-w-0 flex-1 p-2.5 transition-colors focus-visible:ring-3 focus-visible:outline-none pointer-coarse:min-h-11"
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
        {/* 03/09/2026 — TÁCH MÃ IMPORT KHỎI TÊN. Khối "Lịch chăm sau giao hàng" ngay phía
          trên đã tách (care-task-list.tsx), khối này thì chưa → CÙNG một khách hiện hai
          tên khác nhau trên CÙNG một màn: "Quý Tống" ở trên, "cs05.40.08.cskh KH:Quý Tống"
          ở dưới. Người chăm tưởng là hai người. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold tracking-tight">
            {splitImportCode(lead.name).name}
          </span>
          <StatusBadge status={lead.status} />
          <HangThanhVienBadge tongMua={lead.tongMua} ghiDe={lead.hangTvGhiDe} />
          <HangKhachBadge
            hang={don?.hang.hang}
            nguDong={don?.hang.nguDong}
            coDonHong={don?.hang.coDonHong}
          />
        </div>
        {splitImportCode(lead.name).code && (
          <span className="text-muted-foreground font-mono text-[10px]">
            {splitImportCode(lead.name).code}
          </span>
        )}
        <PhoneChip phone={lead.phone} variant="chip" className="mt-1 text-sm" />
        <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs tabular-nums">
          <span>Chốt: {formatMoney(lead.realValue ?? lead.value)}</span>
          <span>Giao: {formatDate(lead.deliveredAt)}</span>
          {lead.resaleAssignedAt && (
            <span>Giao số: {formatDate(lead.resaleAssignedAt)}</span>
          )}
          {lead.resaleNextAt && (
            <span
              className={highlight ? "text-accent-warm font-medium" : undefined}
            >
              <CalendarClock className="mr-0.5 inline size-3" aria-hidden />
              Hẹn: {formatDateTime(lead.resaleNextAt)}
            </span>
          )}
          {/* LẦN CHĂM GẦN NHẤT (14/09/2026): danh sách 500 khách mà không biết ai đã
            gọi hôm qua, ai 2 tháng chưa ai đụng — CSKH gọi trùng hoặc bỏ sót. */}
          <span>
            {lead.lastAt
              ? `Chăm gần nhất: ${timeAgo(lead.lastAt)}`
              : "Chưa chăm lần nào"}
          </span>
        </div>
        {lead.nhan.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {lead.nhan.map((t) => (
              <span
                key={t}
                className="bg-muted text-muted-foreground rounded px-1.5 py-px text-[10px] font-medium"
              >
                {t}
              </span>
            ))}
          </div>
        )}
        {/* ĐƠN ĐÃ MUA (26/08/2026 — chị QL: "chưa có chi tiết từng đơn hàng của từng
          khách"). Danh sách trước đây chỉ có SĐT + một con số tiền; gọi chăm mà không
          biết khách mua gì, mấy lần, lần cuối bao giờ thì không mở lời được. */}
        {don && don.soDon > 0 && (
          <div className="border-border/60 mt-1.5 border-t pt-1.5">
            <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
              <span className="text-foreground font-medium">
                {don.soDon} đơn · {formatMoney(don.tongTien)}
              </span>
              {don.ganNhat && <span>gần nhất {formatDate(don.ganNhat)}</span>}
              {don.soDonHong > 0 && (
                <span className="text-status-bo">{don.soDonHong} trả/hủy</span>
              )}
            </div>
            {don.sanPham.length > 0 && (
              <p className="text-muted-foreground mt-0.5 line-clamp-2 text-xs">
                {don.sanPham.join(" · ")}
              </p>
            )}
          </div>
        )}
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
        className="size-10 shrink-0 self-start rounded-full pointer-coarse:size-12"
      />
    </div>
  );
}

const GRID =
  "hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(300px,1fr))]";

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
  thangNhanSo = [],
  donTheoLead,
  giaoFrom,
  giaoTo,
  noteFrom,
  noteTo,
  chamFrom,
  chamTo,
  henFrom,
  henTo,
  henQuaHan,
  qs,
  nhan,
  gioiHan = 200,
  xemThemHref = null,
}: {
  /** Số khách tối đa đang tải (xem page.tsx CARE_LIST_LIMIT). */
  gioiHan?: number;
  /** Link tải thêm 60 khách; null = đã tới trần. */
  xemThemHref?: string | null;
  /** Việc chăm tự sinh ở mốc D3/D7/D15/D30/D45/D60 sau giao hàng (bảng care_tasks). */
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
  /**
   * SỐ ĐƯỢC CHIA THEO THÁNG + doanh số nhận của tháng đó.
   * Sếp yêu cầu 26/08/2026: người cầm 500 số phải thấy tháng 8 nhận bao nhiêu số,
   * trị giá bao nhiêu; tháng 7 bao nhiêu. Khác với `byMonth` (tháng GIAO HÀNG).
   */
  /** `ds` null = người xem không được thấy (28/09/2026: DS nhận là giá trị đơn gốc do
   *  NGƯỜI KHÁC bán — chỉ admin). */
  thangNhanSo?: { mon: string; n: number; ds: number | null }[];
  /** leadId → tóm tắt đơn đã mua. */
  donTheoLead?: Record<number, TomTatDonCard>;
  /** Lọc thêm (chị QL 24/09/2026): lần CHĂM SÓC gần nhất + HẸN chăm sóc tiếp. */
  chamFrom?: string;
  chamTo?: string;
  henFrom?: string;
  henTo?: string;
  henQuaHan?: boolean;
  /**
   * Chuỗi tham số lọc hiện tại — gắn vào link sang trang khách để thanh
   * "← Trước · Tiếp →" chạy trong ĐÚNG tập đang lọc (chị QL 24/09/2026: lọc 97 khách
   * mà thanh vẫn đếm 644).
   */
  qs?: string;
  /** Lọc thêm (chị QL 14/09/2026): ngày GIAO HÀNG, ngày GHI CHÚ GẦN NHẤT, THẺ. */
  giaoFrom?: string;
  giaoTo?: string;
  noteFrom?: string;
  noteTo?: string;
  nhan?: string;
}) {
  // LỌC THEO THÁNG CŨNG LÀ ĐANG LỌC (03/09/2026). Thiếu `month` ở đây thì khi người
  // chăm chọn tháng: tiêu đề vẫn ghi như danh sách đầy đủ, nút "Xoá lọc" không hiện, và
  // khối "hôm nay cần chăm" vẫn nằm chen giữa kết quả lọc — nhìn không ra là đang lọc.
  const locThem = Boolean(
    giaoFrom ||
    giaoTo ||
    noteFrom ||
    noteTo ||
    chamFrom ||
    chamTo ||
    henFrom ||
    henTo ||
    henQuaHan ||
    nhan,
  );
  const searching =
    Boolean(search && search.trim()) ||
    Boolean(dateFrom || dateTo) ||
    Boolean(month) ||
    locThem;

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

  const tongSo = thangNhanSo.reduce((t, m) => t + m.n, 0);
  const tongDs = thangNhanSo.reduce((t, m) => t + (m.ds ?? 0), 0);
  const coDs = thangNhanSo.some((m) => m.ds != null);

  return (
    <div className="space-y-3">
      {thangNhanSo.length > 0 && !searching && (
        <section className="space-y-2">
          <h2 className="text-muted-foreground mb-1 text-xs font-semibold uppercase tracking-[0.03em]">
            Số được chia theo tháng
          </h2>
          <div className="hc-panel overflow-x-auto">
            <table className="w-full min-w-[320px] text-sm">
              <thead>
                <tr className="bg-muted/40 text-muted-foreground text-[11px] uppercase">
                  <th className="px-3 py-2 text-left font-semibold">
                    Tháng nhận
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    Số data
                  </th>
                  {coDs && (
                    <th className="px-3 py-2 text-right font-semibold">
                      DS nhận
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {thangNhanSo.map((m) => (
                  <tr key={m.mon} className="border-border/60 border-t">
                    <td className="px-3 py-1.5 font-mono text-xs">{m.mon}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {m.n}
                    </td>
                    {coDs && (
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {formatMoney(m.ds)}
                      </td>
                    )}
                  </tr>
                ))}
                <tr className="bg-muted/40 border-border border-t font-semibold">
                  <td className="px-3 py-1.5">Tổng</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {tongSo}
                  </td>
                  {coDs && (
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {formatMoney(tongDs)}
                    </td>
                  )}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {viecCham.length > 0 && !searching && (
        <section>
          <h2 className="text-accent-warm mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <PhoneCall className="size-4" aria-hidden />
            Lịch chăm sau giao hàng ({viecCham.length > 8 ? "8+" : viecCham.length})
          </h2>
          <CareTaskList rows={viecCham.slice(0, 8)} />
          {viecCham.length > 8 && (
            <Link href="/viec-hom-nay" className="text-primary mt-2 inline-block text-sm font-semibold hover:underline">
              Xem đủ lịch chăm ở Việc cần làm hôm nay →
            </Link>
          )}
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
              <CareRow
                key={l.id}
                lead={l}
                highlight
                don={donTheoLead?.[l.id]}
                qs={qs}
              />
            ))}
          </div>
        </section>
      )}

      <section>
        {/* Tìm SĐT/tên + lọc theo NGÀY GIAO SỐ (đợt được chia) — server-side, resale giữ
            hàng nghìn số vẫn tra được. tab=care ẩn để reload vẫn ở đúng tab. */}
        <form
          method="GET"
          className="hc-panel mb-2.5 flex flex-wrap items-end gap-2 p-2.5"
        >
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
              <span className="text-muted-foreground text-[11px]">
                Tháng nhận hàng
              </span>
              <select
                name="cmon"
                defaultValue={month ?? ""}
                className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] transition-colors hover:border-foreground/20 focus-visible:ring-3 focus-visible:outline-none pointer-coarse:h-11"
              >
                <option value="">
                  Mọi tháng (
                  {byMonth.reduce((s, m) => s + m.n, 0).toLocaleString("vi-VN")}
                  )
                </option>
                {byMonth.map((m) => (
                  <option key={m.mon} value={m.mon}>
                    {m.mon.slice(5, 7)}/{m.mon.slice(0, 4)} (
                    {m.n.toLocaleString("vi-VN")})
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-[11px]">
              Giao số từ
            </span>
            <DateField
              name="cdf"
              defaultValue={dateFrom ?? ""}
              className="w-[140px]"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-[11px]">đến</span>
            <DateField
              name="cdt"
              defaultValue={dateTo ?? ""}
              className="w-[140px]"
            />
          </label>
          <Button type="submit" size="sm" className="h-9 pointer-coarse:h-11">
            <Search className="size-4" />
            Lọc
          </Button>
          {searching && (
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-9 pointer-coarse:h-11"
            >
              <Link href="/my?tab=care">Xóa lọc</Link>
            </Button>
          )}
          {/* LỌC THÊM — gấp lại để hàng lọc chính không dài thêm 5 ô; tự mở khi đang
              dùng. Chị QL 14/09/2026: "Lọc ngày giao · Lọc ghi chú gần nhất · Gắn thẻ". */}
          <details className="basis-full" open={locThem}>
            <summary className="text-primary cursor-pointer text-xs font-medium select-none">
              Lọc thêm: ngày giao hàng · ghi chú gần nhất · chăm sóc gần nhất ·
              hẹn chăm · thẻ
            </summary>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">
                  Giao hàng từ
                </span>
                <DateField
                  name="cgf"
                  defaultValue={giaoFrom ?? ""}
                  className="w-[140px]"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">đến</span>
                <DateField
                  name="cgt"
                  defaultValue={giaoTo ?? ""}
                  className="w-[140px]"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">
                  Ghi chú gần nhất từ
                </span>
                <DateField
                  name="cnf"
                  defaultValue={noteFrom ?? ""}
                  className="w-[140px]"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">đến</span>
                <DateField
                  name="cnt"
                  defaultValue={noteTo ?? ""}
                  className="w-[140px]"
                />
              </label>
              {/* LỊCH SỬ CHĂM SÓC — lần chăm sóc gần nhất (hẹp hơn "ghi chú gần
                  nhất": chỉ tính lần ghi chăm sóc, không tính ghi chú thường). */}
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">
                  Chăm gần nhất từ
                </span>
                <DateField
                  name="ccf"
                  defaultValue={chamFrom ?? ""}
                  className="w-[140px]"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">đến</span>
                <DateField
                  name="cct"
                  defaultValue={chamTo ?? ""}
                  className="w-[140px]"
                />
              </label>
              {/* LỊCH CHĂM SÓC — hẹn chăm sóc tiếp đã đặt trên từng khách. */}
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">
                  Hẹn chăm từ
                </span>
                <DateField
                  name="chf"
                  defaultValue={henFrom ?? ""}
                  className="w-[140px]"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">đến</span>
                <DateField
                  name="cht"
                  defaultValue={henTo ?? ""}
                  className="w-[140px]"
                />
              </label>
              <label className="flex items-center gap-1.5 self-end pb-2 text-xs font-medium">
                <input
                  type="checkbox"
                  name="chqh"
                  value="1"
                  defaultChecked={henQuaHan}
                  className="size-4"
                />
                Chỉ hẹn đã tới/quá hạn
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">Thẻ</span>
                <select
                  name="cnhan"
                  defaultValue={nhan ?? ""}
                  className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] transition-colors hover:border-foreground/20 focus-visible:ring-3 focus-visible:outline-none pointer-coarse:h-11"
                >
                  <option value="">Mọi thẻ</option>
                  {NHAN_SAN.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                type="submit"
                size="sm"
                variant="outline"
                className="h-9 pointer-coarse:h-11"
              >
                Áp dụng
              </Button>
            </div>
          </details>
        </form>

        <h2 className="mb-2 text-sm font-semibold">
          {searching
            ? `Kết quả lọc (${list.length})`
            : `Danh sách chăm sóc (${total.toLocaleString("vi-VN")})`}
        </h2>

        {list.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title={
              searching ? "Không tìm thấy khách nào" : "Không có khách nào"
            }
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
                <CareRow
                  key={l.id}
                  lead={l}
                  don={donTheoLead?.[l.id]}
                  qs={qs}
                />
              ))}
            </div>
            {/* CẢNH BÁO CẮT DANH SÁCH — kể cả khi ĐANG LỌC. Trước đây có `!searching`
                nên lọc/tìm ra hơn 200 khách là im lặng cắt còn 200, người chăm tưởng
                job chỉ có ngần ấy và bỏ sót khách thật. */}
            {/* `total` là tổng KHÔNG lọc. Đang lọc mà ra 1/3 là kết quả ĐỦ, không phải
                bị cắt — trước đây vẫn in "Thu hẹp bộ lọc để thấy hết" (soi 14/09/2026).
                Khi lọc chỉ cảnh báo lúc chạm trần 200. */}
            {!searching && total > list.length ? (
              <p className="text-muted-foreground mt-3 text-center text-xs">
                Đang xem {list.length} khách / tổng{" "}
                {total.toLocaleString("vi-VN")}.{" "}
                {xemThemHref ? (
                  <a href={xemThemHref} className="text-primary font-semibold hover:underline">
                    Xem thêm 60 khách
                  </a>
                ) : (
                  "Dùng ô tìm để tra khách cũ hơn."
                )}
              </p>
            ) : list.length >= gioiHan ? (
              <p className="text-muted-foreground mt-3 text-center text-xs">
                Đang hiện {gioiHan} kết quả đầu —{" "}
                {xemThemHref ? (
                  <a href={xemThemHref} className="text-primary font-semibold hover:underline">
                    xem thêm 60
                  </a>
                ) : (
                  "thu hẹp bộ lọc để thấy hết."
                )}
              </p>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
