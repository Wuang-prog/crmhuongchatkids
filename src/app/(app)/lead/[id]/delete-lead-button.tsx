"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { PhoneChip } from "@/components/phone-chip";
import { deleteLeads } from "@/app/(app)/leads/delete-actions";

export function DeleteLeadButton({
  leadId,
  name,
  phone,
  statusLabel,
  capiSent,
  hasShipping,
}: {
  leadId: number;
  name: string;
  phone: string;
  statusLabel: string;
  capiSent: boolean;
  hasShipping: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function onDelete() {
    startTransition(async () => {
      const res = await deleteLeads({ leadIds: [leadId] });
      if (res.ok) {
        toast.success("Đã xóa lead");
        router.push("/leads");
      } else {
        toast.error(res.error);
        setOpen(false);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="size-4" />
          Xóa lead
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2">
            <TriangleAlert className="text-destructive size-5" />
            Xóa lead vĩnh viễn?
          </DialogTitle>
          <DialogDescription>
            Xóa cứng lead cùng toàn bộ nhật ký và đơn giao liên quan — không hồi
            phục được.
          </DialogDescription>
        </DialogHeader>

        <div className="border-border space-y-1 rounded-md border p-3 text-sm">
          <p className="font-medium">{name}</p>
          <PhoneChip phone={phone} variant="muted" className="block" />
          <p className="text-muted-foreground">Trạng thái: {statusLabel}</p>
        </div>

        {(capiSent || hasShipping) && (
          <div className="border-destructive/40 bg-destructive/5 text-destructive space-y-1 rounded-md border p-3 text-xs">
            {capiSent && (
              <p className="flex items-start gap-1.5">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                Đã bắn Purchase về Meta — xóa lead <b>không thu hồi</b> được event
                đã gửi.
              </p>
            )}
            {hasShipping && (
              <p className="flex items-start gap-1.5">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                Lead có đơn giao (shipping) — đơn sẽ bị xóa khỏi CRM.
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Hủy
          </Button>
          <Button variant="destructive" onClick={onDelete} disabled={pending}>
            {pending && <LoaderCircle className="animate-spin" />}
            Xóa lead
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
