"use client";

import { useActionState, useEffect, useRef } from "react";
import { LoaderCircle, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/empty-state";
import { PhoneChip } from "@/components/phone-chip";
import { formatDateTime } from "@/lib/format";
import {
  addWholesaleAction,
  removeWholesaleAction,
  type WholesaleActionState,
} from "./actions";

export type WholesaleRow = {
  id: number;
  phone: string;
  name: string | null;
  note: string | null;
  createdAt: string;
  createdByName: string | null;
  leadCount: number;
};

const TRANG_THAI_DAU: WholesaleActionState = {};

export function WholesaleClient({ rows }: { rows: WholesaleRow[] }) {
  const [addState, addAction, adding] = useActionState(
    addWholesaleAction,
    TRANG_THAI_DAU,
  );
  const [delState, delAction, deleting] = useActionState(
    removeWholesaleAction,
    TRANG_THAI_DAU,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (addState.ok) {
      toast.success(addState.ok);
      formRef.current?.reset();
    }
    if (addState.error) toast.error(addState.error);
  }, [addState]);

  useEffect(() => {
    if (delState.ok) toast.success(delState.ok);
    if (delState.error) toast.error(delState.error);
  }, [delState]);

  return (
    <div className="space-y-4">
      <form
        ref={formRef}
        action={addAction}
        className="bg-card border-border space-y-3 rounded-lg border p-3"
      >
        <div className="space-y-1.5">
          <Label htmlFor="phones">Số điện thoại khách sỉ</Label>
          <textarea
            id="phones"
            name="phones"
            rows={4}
            required
            placeholder={"Dán nhiều số một lần — mỗi dòng 1 số, hoặc ngăn bằng dấu phẩy.\n0978554786\n0844126688"}
            className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 w-full rounded-md border px-3 py-2 font-mono text-sm focus-visible:ring-2 focus-visible:outline-none"
          />
          <p className="text-muted-foreground text-xs">
            Số thêm vào đây sẽ <b>biến mất khỏi mọi màn hình</b> của telesale, quản lý và
            resale — kể cả tìm kiếm và file CSV. Chỉ admin còn thấy.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="name">Tên gọi (không bắt buộc)</Label>
            <Input id="name" name="name" placeholder="VD: Chị Lan – sỉ Hà Nội" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="note">Ghi chú (không bắt buộc)</Label>
            <Input id="note" name="note" placeholder="VD: sếp trực tiếp chăm" />
          </div>
        </div>
        <Button type="submit" disabled={adding} className="pointer-coarse:h-11">
          {adding ? <LoaderCircle className="animate-spin" /> : <Plus />}
          Thêm vào khách sỉ
        </Button>
      </form>

      {rows.length === 0 ? (
        <EmptyState
          icon={Plus}
          title="Chưa có khách sỉ nào"
          description="Dán danh sách số vào ô trên để ẩn khỏi telesale."
        />
      ) : (
        <div className="bg-card border-border overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Số điện thoại</TableHead>
                <TableHead>Tên</TableHead>
                <TableHead>Ghi chú</TableHead>
                <TableHead className="text-right">Lead đang ẩn</TableHead>
                <TableHead>Thêm bởi</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <PhoneChip phone={r.phone} variant="plain" />
                  </TableCell>
                  <TableCell>{r.name ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {r.note ?? "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.leadCount}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {r.createdByName ?? "—"}
                    <br />
                    {formatDateTime(new Date(r.createdAt))}
                  </TableCell>
                  <TableCell>
                    <form action={delAction}>
                      <input type="hidden" name="phone" value={r.phone} />
                      <Button
                        type="submit"
                        variant="ghost"
                        size="icon"
                        disabled={deleting}
                        aria-label={`Bỏ ${r.phone} khỏi khách sỉ`}
                        title="Bỏ khỏi khách sỉ (lead hiện lại với telesale)"
                      >
                        <Trash2 className="text-destructive size-4" />
                      </Button>
                    </form>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
