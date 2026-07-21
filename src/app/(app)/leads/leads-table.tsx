"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LoaderCircle, Trash2, TriangleAlert, X } from "lucide-react";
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
import { LeadActivityMeta } from "@/components/lead-activity-meta";
import type { LeadInteraction } from "@/lib/lead-interactions";
import { deleteLeads } from "./delete-actions";

export type LeadRow = {
  id: number;
  name: string;
  phone: string;
  product: string | null;
  value: number | null;
  status: LeadStatusValue;
  assigneeName: string | null;
  createdAt: string;
  deliveredAt: string | null;
  returning: boolean;
  capiSent: boolean;
  hasShipping: boolean;
  interaction?: LeadInteraction;
};

export function LeadsTable({
  rows,
  isAdmin,
}: {
  rows: LeadRow[];
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [pending, startTransition] = useTransition();

  const toggle = (id: number) =>
    setSelected((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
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
  const capiCount = selectedRows.filter((r) => r.capiSent).length;
  const shipCount = selectedRows.filter((r) => r.hasShipping).length;
  const confirmOk = confirmText.trim().toUpperCase() === "XOA";

  function onDelete() {
    startTransition(async () => {
      const res = await deleteLeads({ leadIds: [...selected] });
      if (res.ok) {
        toast.success(`Đã xóa ${res.deleted} lead`);
        setSelected(new Set());
        setConfirmText("");
        setDialogOpen(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  const empty = rows.length === 0;

  return (
    <>
      {/* Mobile: mỗi lead là 1 card dọc — không cuộn ngang, thao tác 1 tay */}
      <ul className="space-y-2 md:hidden">
        {empty && (
          <li className="border-border text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
            Không có lead nào khớp bộ lọc.
          </li>
        )}
        {rows.map((l) => (
          <li key={l.id} className="flex items-stretch gap-2">
            {isAdmin && (
              <label className="flex shrink-0 items-center pl-1">
                <Checkbox
                  checked={selected.has(l.id)}
                  onCheckedChange={() => toggle(l.id)}
                  aria-label={`Chọn ${l.name}`}
                />
              </label>
            )}
            <Link
              href={`/lead/${l.id}`}
              className="bg-card border-border hover:border-primary/40 block flex-1 rounded-lg border p-3 shadow-xs transition-colors"
              style={{
                borderLeftColor: `var(${STATUS_META[l.status].cssVar})`,
                borderLeftWidth: 3,
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium">{l.name}</span>
                  {l.returning && <ReturningBadge />}
                </div>
                <StatusBadge status={l.status} />
              </div>
              <p className="text-muted-foreground mt-1 font-mono text-sm">
                {l.phone}
              </p>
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
              <LeadActivityMeta interaction={l.interaction} />
            </Link>
          </li>
        ))}
      </ul>

      <div className="border-border hidden overflow-x-auto rounded-lg border md:block">
        <Table className="min-w-[860px]">
          <TableHeader>
            <TableRow>
              {isAdmin && (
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
            {empty && (
              <TableRow>
                <TableCell
                  colSpan={isAdmin ? 10 : 9}
                  className="text-muted-foreground h-24 text-center"
                >
                  Không có lead nào khớp bộ lọc.
                </TableCell>
              </TableRow>
            )}
            {rows.map((l) => (
              <TableRow
                key={l.id}
                data-state={selected.has(l.id) ? "selected" : undefined}
              >
                {isAdmin && (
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
                    href={`/lead/${l.id}`}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {l.name}
                  </Link>{" "}
                  {l.returning && <ReturningBadge />}
                </TableCell>
                <TableCell className="font-mono">{l.phone}</TableCell>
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
                    className="mt-0"
                  />
                </TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {formatDateTime(l.createdAt)}
                </TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {formatDate(l.deliveredAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Thanh thao tác nổi khi có lead được chọn (admin) */}
      {isAdmin && selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
          <div className="bg-card border-border flex items-center gap-3 rounded-full border px-4 py-2 shadow-lg">
            <span className="text-sm font-medium">
              Đã chọn {selected.size}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-8"
              onClick={() => setSelected(new Set())}
            >
              <X className="size-4" />
              Bỏ chọn
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="h-8"
              onClick={() => setDialogOpen(true)}
            >
              <Trash2 className="size-4" />
              Xóa {selected.size} lead
            </Button>
          </div>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <TriangleAlert className="text-destructive size-5" />
              Xóa {selected.size} lead vĩnh viễn?
            </DialogTitle>
            <DialogDescription>
              Xóa cứng các lead cùng toàn bộ nhật ký và đơn giao — không hồi phục
              được.
            </DialogDescription>
          </DialogHeader>

          <div className="border-border max-h-48 space-y-1 overflow-y-auto rounded-md border p-2 text-sm">
            {selectedRows.map((l) => (
              <div
                key={l.id}
                className="flex items-center justify-between gap-2 px-1 py-0.5"
              >
                <span className="truncate">
                  {l.name}{" "}
                  <span className="text-muted-foreground font-mono">
                    {l.phone}
                  </span>
                </span>
                <StatusBadge status={l.status} />
              </div>
            ))}
          </div>

          {(capiCount > 0 || shipCount > 0) && (
            <div className="border-destructive/40 bg-destructive/5 text-destructive space-y-1 rounded-md border p-3 text-xs">
              {capiCount > 0 && (
                <p className="flex items-start gap-1.5">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                  {capiCount} lead đã bắn Purchase về Meta — xóa{" "}
                  <b>không thu hồi</b> được event đã gửi.
                </p>
              )}
              {shipCount > 0 && (
                <p className="flex items-start gap-1.5">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                  {shipCount} lead có đơn giao — đơn sẽ bị xóa khỏi CRM.
                </p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="confirm-xoa" className="text-sm">
              Gõ <b>XOA</b> để xác nhận:
            </label>
            <Input
              id="confirm-xoa"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              autoComplete="off"
              placeholder="XOA"
            />
          </div>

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
              disabled={pending || !confirmOk}
            >
              {pending && <LoaderCircle className="animate-spin" />}
              Xóa {selected.size} lead
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
