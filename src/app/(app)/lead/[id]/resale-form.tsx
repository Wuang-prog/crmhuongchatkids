"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HeartHandshake, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DateField } from "@/components/date-field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

function toLocalDateInput(iso: string | null): string {
  return iso ? iso.slice(0, 10) : "";
}
function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ResaleForm({
  leadId,
  deliveredAt,
  resaleNote,
  resaleNextAt,
  resaleUserName,
}: {
  leadId: number;
  deliveredAt: string | null;
  resaleNote: string | null;
  resaleNextAt: string | null;
  resaleUserName: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [delivered, setDelivered] = useState(toLocalDateInput(deliveredAt));
  const [nextAt, setNextAt] = useState(toLocalDatetimeInput(resaleNextAt));
  const [note, setNote] = useState(resaleNote ?? "");
  // Ẩn ô ngày/form khi CHƯA gán resale & chưa có dữ liệu (trước đây trơ 2 ô ngày trống
  // vô nghĩa giữa panel). Chỉ hiện khi liên quan; QL vẫn mở được qua nút bên dưới.
  const relevant = Boolean(resaleUserName || deliveredAt || resaleNextAt || resaleNote);
  const [expanded, setExpanded] = useState(relevant);

  function save() {
    startTransition(async () => {
      const res = await fetch(`/api/leads/${leadId}/resale`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // CHỈ GỬI TRƯỜNG THỰC SỰ ĐỔI (03/09/2026). Trước đây gửi cả 3 trường mỗi lần lưu,
        // mà state của form này chụp lúc DỰNG component. Kịch bản thật: người chăm bấm
        // "Đánh dấu đã giao" ở cột bên cạnh (ghi deliveredAt vào DB) rồi bấm "Lưu chăm
        // sóc" ở đây → form vẫn giữ `delivered` = "" của lúc mở trang → gửi
        // deliveredAt: null → XOÁ MẤT ngày giao vừa đánh dấu, mà không báo gì.
        // Server hiểu `undefined` = không đụng tới cột, nên bỏ hẳn khoá là an toàn.
        body: JSON.stringify(
          (() => {
            const body: Record<string, unknown> = {};
            if (delivered !== toLocalDateInput(deliveredAt)) {
              body.deliveredAt = delivered
                ? new Date(`${delivered}T12:00:00+07:00`).toISOString()
                : null;
            }
            if (nextAt !== toLocalDatetimeInput(resaleNextAt)) {
              body.resaleNextAt = nextAt ? new Date(nextAt).toISOString() : null;
            }
            if (note !== (resaleNote ?? "")) body.resaleNote = note;
            return body;
          })(),
        ),
      });
      if (res.ok) {
        toast.success("Đã lưu chăm sóc");
        router.refresh();
      } else {
        const data = await res.json().catch(() => null);
        toast.error(loiTiengViet(data?.error, res.status, "Chưa lưu được"));
      }
    });
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="font-heading flex items-center gap-1.5 text-sm">
          <HeartHandshake className="text-status-len-don size-4" aria-hidden />
          Chăm sóc sau bán
        </CardTitle>
        <CardDescription>
          {resaleUserName
            ? `Phụ trách: ${resaleUserName}`
            : "Chưa gán resale — gán ở trang Chăm sóc sau bán."}
        </CardDescription>
      </CardHeader>
      {!expanded ? (
        <CardContent className="pt-0">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/40 rounded text-sm underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:outline-none"
          >
            + Thêm ghi chú / hẹn chăm sóc
          </button>
        </CardContent>
      ) : (
      <CardContent className="space-y-3 pt-0">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="delivered">Ngày giao hàng</Label>
            <DateField
              id="delivered"
              value={delivered}
              onChange={setDelivered}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="next-care">Hẹn chăm sóc tiếp</Label>
            <DateField
              id="next-care"
              type="datetime-local"
              value={nextAt}
              onChange={setNextAt}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="resale-note">Ghi chú chăm sóc</Label>
          <Textarea
            id="resale-note"
            rows={2}
            placeholder="vd: đã giao, hẹn 2 tuần hỏi thăm…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <Button onClick={save} disabled={pending} className="h-11 w-full">
          {pending && <LoaderCircle className="animate-spin" />}
          Lưu chăm sóc
        </Button>
      </CardContent>
      )}
    </Card>
  );
}
