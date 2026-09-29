"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LoaderCircle, SearchX, Trash2, TriangleAlert, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { STATUS_META, StatusBadge, type LeadStatusValue } from "@/lib/status-meta";
import { ReturningBadge } from "@/app/(app)/queue/queue-client";
import { UserAvatar } from "@/components/user-avatar";
import { PhoneChip } from "@/components/phone-chip";
import { EmptyState } from "@/components/empty-state";
import { LeadActivityMeta } from "@/components/lead-activity-meta";
import { LeadAge } from "@/components/lead-age";
import { CallButton } from "@/components/call-button";
import { LeadQualityBadges } from "@/components/lead-quality-badges";
import type { LeadInteraction } from "@/lib/lead-interactions";
import type { DupSuspect } from "@/lib/lead-quality";
import type { KetQuaHang } from "@/lib/hang-khach";
import { HangKhachBadge } from "@/components/hang-khach-badge";
import { deleteLeads } from "./delete-actions";
import { HangThanhVienBadge } from "@/components/hang-thanh-vien-badge";

export type LeadRow = {
  /** Tổng đã mua (cùng SĐT) — hạng thành viên (29/09/2026). */
  tongMua: number;
  hangTvGhiDe: string | null;
  id: number;
  name: string;
  phone: string;
  product: string | null;
  value: number | null;
  status: LeadStatusValue;
  assigneeName: string | null;
  createdAt: string;
  /** Mốc chia cho sale — gốc của đồng hồ SLA (chưa chia thì tính từ lúc lead về). */
  assignedAt: string | null;
  deliveredAt: string | null;
  returning: boolean;
  capiSent: boolean;
  hasShipping: boolean;
  interaction?: LeadInteraction;
  invalidPhone?: boolean;
  dupOf?: DupSuspect | null;
  /** Hạng khách tính live từ đơn (lib/ho-so-khach) — null khi chưa tải. */
  hang?: KetQuaHang | null;
};

export function LeadsTable({
  rows,
  isAdmin,
  canRecall = false,
  telesales = [],
  listQs = "",
}: {
  rows: LeadRow[];
  isAdmin: boolean;
  canRecall?: boolean; // QL/admin — thu hồi lẻ lead đã chọn
  telesales?: { id: number; displayName: string }[];
  /** Query string bộ lọc hiện tại — để mở lead kèm thanh Trước/Tiếp đúng danh sách. */
  listQs?: string;
}) {
  // Mở lead kèm ?from=leads + bộ lọc → trang chi tiết có nút gọi tuần tự đúng danh sách.
  const leadHref = (id: number) =>
    `/lead/${id}?from=leads${listQs ? `&${listQs}` : ""}`;
  const router = useRouter();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [recallOpen, setRecallOpen] = useState(false);
  const [recallTo, setRecallTo] = useState(""); // "" = về hàng chờ; id = chia cho sale
  const [pending, startTransition] = useTransition();
  const canManage = isAdmin || canRecall;

  const toggle = (id: number) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggleAll = () =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (rows.every((r) => n.has(r.id))) rows.forEach((r) => n.delete(r.id));
      else rows.forEach((r) => n.add(r.id));
      return n;
    });

  const selectedRows = rows.filter((r) => selected.has(r.id));
  const confirmOk = confirmText.trim().toUpperCase() === "XOA";
  // Thu hồi: bỏ qua lead đã chốt (không rút được — cùng họ lỗi race)
  const closedSelected = selectedRows.filter(
    (r) => r.status === "chot" || r.status === "len_don",
  );
  const recallableRows = selectedRows.filter(
    (r) => r.status !== "chot" && r.status !== "len_don",
  );

  function onRecall() {
    const ids = recallableRows.map((r) => r.id);
    if (ids.length === 0) return;
    const toUserId = recallTo ? Number(recallTo) : null;
    startTransition(async () => {
      const res = await fetch("/api/leads/recall-selected", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: ids, toUserId }),
      });
      if (res.ok) {
        const data = await res.json();
        const target = toUserId
          ? telesales.find((t) => t.id === toUserId)?.displayName
          : null;
        toast.success(
          target
            ? `Đã thu hồi & chia ${data.recalled} lead cho ${target}`
            : `Đã thu hồi ${data.recalled} lead về hàng chờ`,
        );
        setSelected(new Set());
        setRecallOpen(false);
        setRecallTo("");
        router.refresh();
      } else {
        const d = await res.json().catch(() => null);
        toast.error(`Thu hồi thất bại (${d?.error ?? res.status})`);
      }
    });
  }

  function onDelete() {
    startTransition(async () => {
      // GỬI ĐÚNG CÁI HỘP THOẠI ĐÃ LIỆT KÊ (03/09/2026). `selected` là Set giữ nguyên khi
      // chuyển trang / đổi bộ lọc, còn hộp thoại xác nhận chỉ liệt kê `selectedRows` =
      // lead CÓ TRÊN TRANG HIỆN TẠI. Gửi `[...selected]` là xoá luôn những lead người
      // dùng KHÔNG hề nhìn thấy trong danh sách xác nhận — xoá lead là mất dữ liệu thật.
      const res = await deleteLeads({ leadIds: selectedRows.map((r) => r.id) });
      if (res.ok) {
        toast.success(`Đã xóa ${res.deleted} lead`);
        if (res.blocked.length > 0) {
          toast.warning(
            `${res.blocked.length} lead có dữ liệu tiền — GIỮ lại (không xóa để bảo toàn số liệu).`,
          );
        }
        setSelected(new Set());
        setConfirmText("");
        setDialogOpen(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  // Lead "sạch" (xóa được) theo dữ liệu client biết — server vẫn là nơi chốt chặn thật.
  // Có dấu vết tiền = đã chốt/lên đơn HOẶC đã gửi Meta HOẶC có đơn giao → GIỮ lại.
  const blockedSelected = selectedRows.filter(
    (r) =>
      r.status === "chot" || r.status === "len_don" || r.capiSent || r.hasShipping,
  );
  const cleanCount = selectedRows.length - blockedSelected.length;

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={SearchX}
        title="Không có lead nào khớp bộ lọc"
        description="Thử nới bộ lọc, đổi trạng thái hoặc xóa lọc để xem tất cả lead."
      />
    );
  }

  return (
    <>
      {/* Mobile: mỗi lead là 1 card dọc — không cuộn ngang, thao tác 1 tay */}
      <ul className="space-y-2 md:hidden">
        {rows.map((l) => (
          <li key={l.id} className="flex items-stretch gap-2">
            {canManage && (
              <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
                <Checkbox
                  checked={selected.has(l.id)}
                  onCheckedChange={() => toggle(l.id)}
                  aria-label={`Chọn ${l.name}`}
                />
              </label>
            )}
            <Link
              href={leadHref(l.id)}
              className="bg-card border-border hc-glow hc-press focus-visible:ring-ring/40 block min-w-0 flex-1 rounded-lg border p-2.5 shadow-xs focus-visible:ring-2 focus-visible:outline-none"
              style={{
                borderLeftColor: `var(${STATUS_META[l.status].cssVar})`,
                borderLeftWidth: 3,
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium">{l.name}</span>
                  {l.returning && <ReturningBadge />}
                  <HangThanhVienBadge tongMua={l.tongMua} ghiDe={l.hangTvGhiDe} />
                  <HangKhachBadge
                    hang={l.hang?.hang}
                    nguDong={l.hang?.nguDong}
                    coDonHong={l.hang?.coDonHong}
                  />
                </div>
                <StatusBadge status={l.status} />
              </div>
              <PhoneChip phone={l.phone} className="mt-1 text-sm" />
              <LeadQualityBadges
                invalidPhone={l.invalidPhone}
                dupOf={l.dupOf}
                className="mt-1"
              />
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="text-muted-foreground min-w-0 truncate text-sm">
                  {l.product ?? "—"}
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">
                  {formatMoney(l.value)}
                </span>
              </div>
              <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                <span>
                  {l.assigneeName ? `Gán: ${l.assigneeName}` : "Chưa gán"}
                </span>
                <span>Tạo {formatDateTime(l.createdAt)}</span>
                {l.deliveredAt && <span>Giao {formatDate(l.deliveredAt)}</span>}
              </div>
              <LeadAge
                className="mt-1.5"
                at={l.assignedAt ?? l.createdAt}
                status={l.status}
                touched={Boolean(l.interaction?.lastAt)}
                prefix={l.assignedAt ? "nhận" : "về"}
              />
            </Link>
            {/* Nằm NGOÀI <Link> — xem chú thích cùng ngày ở my/page.tsx. */}
            <LeadActivityMeta
              interaction={l.interaction}
              leadId={l.id}
              className="hidden"
            />
            {/* Gọi NGAY từ danh sách — trước đây phải mở thêm trang chi tiết mới có
                nút gọi (+2 chạm cho mỗi cuộc, sale gọi 50-100 số/ngày). */}
            <CallButton
              leadId={l.id}
              phone={l.phone}
              size="icon"
              className="size-10 shrink-0 self-start rounded-full pointer-coarse:size-12"
            />
          </li>
        ))}
      </ul>

      {/* ĐÃ THỬ tiêu đề dính (sticky) ngày 03/09/2026 rồi GỠ BỎ — đo thật trong Chrome:
          bảng này rộng 1358px trong khung 1136px (10 cột, nội dung tự nới), nên khi gỡ
          `overflow-x` để sticky hoạt động thì hai cột cuối "Tạo lúc" và "Ngày giao" nằm ở
          1525px/1623px — RA NGOÀI MÀN HÌNH và không cuộn tới được. Mất dữ liệu nhìn thấy
          còn tệ hơn nhiều so với lợi ích tiêu đề dính. Giữ `overflow-x-auto` ở MỌI kích
          thước. Muốn có sticky thật thì phải đổi sang khung cuộn dọc riêng (đổi hành vi
          cuộn của người dùng) — việc lớn, cần cân nhắc riêng. */}
      <div className="hidden md:block">
        <Table className="min-w-[860px]">
          <TableHeader>
            <TableRow>
              {canManage && (
                <TableHead className="w-10">
                  <Checkbox
                    checked={allOnPage}
                    onCheckedChange={toggleAll}
                    aria-label="Chọn tất cả trên trang"
                  />
                </TableHead>
              )}
              <TableHead>Khách</TableHead>
              <TableHead>SĐT</TableHead>
              <TableHead>Sản phẩm</TableHead>
              <TableHead className="text-right">Giá trị</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead>Người gán</TableHead>
              <TableHead>Hoạt động</TableHead>
              <TableHead>Tạo lúc</TableHead>
              <TableHead>Ngày giao</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((l) => (
              <TableRow
                key={l.id}
                data-state={selected.has(l.id) ? "selected" : undefined}
              >
                {canManage && (
                  <TableCell>
                    <Checkbox
                      checked={selected.has(l.id)}
                      onCheckedChange={() => toggle(l.id)}
                      aria-label={`Chọn ${l.name}`}
                    />
                  </TableCell>
                )}
                <TableCell>
                  <Link
                    href={leadHref(l.id)}
                    className="focus-visible:ring-ring/40 rounded-sm font-medium underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:outline-none"
                  >
                    {l.name}
                  </Link>{" "}
                  {l.returning && <ReturningBadge />}
                  <HangThanhVienBadge tongMua={l.tongMua} ghiDe={l.hangTvGhiDe} />
                  <HangKhachBadge
                    hang={l.hang?.hang}
                    nguDong={l.hang?.nguDong}
                    coDonHong={l.hang?.coDonHong}
                    className="ml-1"
                  />
                </TableCell>
                <TableCell>
                  <span className="flex items-center gap-1.5">
                    <PhoneChip leadId={l.id} variant="plain" phone={l.phone} />
                    <CallButton
                      leadId={l.id}
                      phone={l.phone}
                      size="icon"
                      variant="outline"
                      className="size-8 shrink-0 rounded-full pointer-coarse:size-11"
                    />
                  </span>
                  <LeadQualityBadges
                    invalidPhone={l.invalidPhone}
                    dupOf={l.dupOf}
                    className="mt-1 flex"
                  />
                </TableCell>
                <TableCell className="max-w-40 truncate">
                  {l.product ?? "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(l.value)}
                </TableCell>
                <TableCell>
                  <StatusBadge status={l.status} />
                </TableCell>
                <TableCell>
                  {l.assigneeName ? (
                    <span className="flex items-center gap-1.5">
                      <UserAvatar
                        name={l.assigneeName}
                        className="size-5 text-[10px]"
                      />
                      <span className="truncate">{l.assigneeName}</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="max-w-[220px]">
                  <LeadActivityMeta
                    interaction={l.interaction}
                    leadId={l.id}
                    className="mt-0"
                  />
                </TableCell>
                <TableCell className="text-muted-foreground text-sm tabular-nums">
                  {formatDateTime(l.createdAt)}
                  <br />
                  <LeadAge
                    className="mt-1"
                    at={l.assignedAt ?? l.createdAt}
                    status={l.status}
                    touched={Boolean(l.interaction?.lastAt)}
                    prefix={l.assignedAt ? "nhận" : "về"}
                  />
                </TableCell>
                <TableCell className="text-muted-foreground text-sm tabular-nums">
                  {formatDate(l.deliveredAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Thanh thao tác nổi khi có lead được chọn (QL: thu hồi · admin: + xóa) */}
      {canManage && selected.size > 0 && (
        // bottom-20 trên mobile: nhường chỗ cho thanh tab dưới (chồng lên thì bấm
        // "Thu hồi/Xóa" là trúng tab điều hướng).
        <div className="fixed inset-x-0 bottom-20 z-40 flex justify-center px-4 md:bottom-4">
          <div className="bg-card border-border flex flex-wrap items-center justify-center gap-1.5 rounded-lg border px-3 py-2 shadow-lg">
            <span className="text-sm font-medium">Đã chọn {selected.size}</span>
            <Button
              variant="ghost"
              size="sm"
              className="h-9 pointer-coarse:h-11"
              onClick={() => setSelected(new Set())}
            >
              <X className="size-4" />
              Bỏ chọn
            </Button>
            {canRecall && (
              <Button
                variant="outline"
                size="sm"
                className="h-9 pointer-coarse:h-11"
                onClick={() => setRecallOpen(true)}
              >
                <Undo2 className="size-4" />
                Thu hồi
              </Button>
            )}
            {isAdmin && (
              <Button
                variant="destructive"
                size="sm"
                className="h-9 px-4 pointer-coarse:h-11"
                onClick={() => setDialogOpen(true)}
              >
                <Trash2 className="size-4" />
                Xóa
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Dialog thu hồi lẻ */}
      <Dialog open={recallOpen} onOpenChange={setRecallOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <Undo2 className="text-primary size-5" />
              Thu hồi {recallableRows.length} lead
            </DialogTitle>
            <DialogDescription>
              Rút lead khỏi sale đang giữ → về hàng chờ hoặc chia thẳng cho sale
              khác trong 1 thao tác.
            </DialogDescription>
          </DialogHeader>

          {closedSelected.length > 0 && (
            <div className="border-destructive/40 bg-destructive/5 text-destructive flex items-start gap-1.5 rounded-md border p-2.5 text-xs">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
              {closedSelected.length} lead đã chốt/lên đơn — <b>không thu hồi được</b>,
              sẽ bỏ qua.
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="recall-to" className="text-sm font-medium">
              Thu hồi tới
            </label>
            <select
              id="recall-to"
              value={recallTo}
              onChange={(e) => setRecallTo(e.target.value)}
              className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 w-full rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
            >
              <option value="">↩︎ Về hàng chờ chưa chia</option>
              {telesales.map((t) => (
                <option key={t.id} value={t.id}>
                  Chia thẳng cho {t.displayName}
                </option>
              ))}
            </select>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRecallOpen(false)}
              disabled={pending}
            >
              Hủy
            </Button>
            <Button
              onClick={onRecall}
              disabled={pending || recallableRows.length === 0}
            >
              {pending && <LoaderCircle className="animate-spin" />}
              Thu hồi {recallableRows.length > 0 ? recallableRows.length : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <TriangleAlert className="text-destructive size-5" />
              Xóa lead vĩnh viễn?
            </DialogTitle>
            <DialogDescription>
              Chỉ xóa lead “sạch” (chưa chốt, không đơn giao/tái mua, chưa gửi
              Meta). Lead có dữ liệu tiền được GIỮ lại để bảo toàn số liệu — không
              hồi phục được.
            </DialogDescription>
          </DialogHeader>

          <div className="border-border max-h-48 space-y-1 overflow-y-auto rounded-md border p-2 text-sm">
            {selectedRows.map((l) => {
              const kept = blockedSelected.some((b) => b.id === l.id);
              return (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-2 px-1 py-0.5"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {kept && (
                      <span className="text-accent-warm bg-accent-warm/10 shrink-0 rounded px-1 py-0.5 text-[10px] font-medium">
                        GIỮ
                      </span>
                    )}
                    <span className="truncate">{l.name}</span>
                    <PhoneChip variant="muted" phone={l.phone} />
                  </span>
                  <StatusBadge status={l.status} />
                </div>
              );
            })}
          </div>

          {blockedSelected.length > 0 && (
            <div className="border-accent-warm/40 bg-accent-warm/10 text-accent-warm rounded-md border p-3 text-xs">
              <p className="flex items-start gap-1.5">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  <b>{blockedSelected.length}</b> lead có dữ liệu tiền (đã chốt /
                  đơn giao / đã gửi Meta) — <b>GIỮ lại</b>, không xóa.{" "}
                  {cleanCount > 0
                    ? `Chỉ ${cleanCount} lead sạch sẽ bị xóa.`
                    : "Không có lead sạch nào để xóa."}
                </span>
              </p>
            </div>
          )}

          {cleanCount > 0 && (
            <div className="space-y-1.5">
              <label htmlFor="confirm-xoa" className="text-sm">
                Gõ <b>XOA</b> để xác nhận xóa {cleanCount} lead sạch:
              </label>
              <Input
                id="confirm-xoa"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                autoComplete="off"
                placeholder="XOA"
              />
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={pending}
            >
              Hủy
            </Button>
            <Button
              variant="destructive"
              onClick={onDelete}
              disabled={pending || !confirmOk || cleanCount === 0}
            >
              {pending && <LoaderCircle className="animate-spin" />}
              Xóa {cleanCount} lead
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
