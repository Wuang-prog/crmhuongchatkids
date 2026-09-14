"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Undo2 } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Telesale = { id: number; displayName: string; pending: number };

export function RecallClient({
  projectId,
  telesales,
}: {
  projectId: number;
  telesales: Telesale[];
}) {
  const router = useRouter();
  const [fromId, setFromId] = useState<string>("");
  const [toId, setToId] = useState<string>("queue");
  const [pending, startTransition] = useTransition();

  const from = telesales.find((t) => t.id === Number(fromId));

  function recall() {
    if (!from) return;
    startTransition(async () => {
      const res = await fetch("/api/leads/recall", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          fromUserId: from.id,
          toUserId: toId === "queue" ? null : Number(toId),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        const dest =
          toId === "queue"
            ? "hàng chờ"
            : telesales.find((t) => t.id === Number(toId))?.displayName;
        toast.success(`Đã thu hồi ${data.recalled} lead → ${dest}`);
        setFromId("");
        router.refresh();
      } else {
        toast.error(loiTiengViet(data?.error, res.status, "Chưa thu hồi được"));
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading text-base">
          Chọn người cần thu hồi
        </CardTitle>
        <CardDescription>
          Chỉ lead đang treo bị thu hồi — lead đã Chốt/Lên đơn/Bỏ giữ nguyên.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-muted-foreground mb-1 text-sm">Thu hồi từ</p>
            <Select value={fromId} onValueChange={setFromId}>
              <SelectTrigger className="w-full" aria-label="Thu hồi từ">
                <SelectValue placeholder="Chọn sale" />
              </SelectTrigger>
              <SelectContent>
                {telesales.map((t) => (
                  <SelectItem key={t.id} value={String(t.id)}>
                    {t.displayName} · {t.pending} lead treo
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <p className="text-muted-foreground mb-1 text-sm">Chuyển đến</p>
            <Select value={toId} onValueChange={setToId}>
              <SelectTrigger className="w-full" aria-label="Chuyển đến">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="queue">← Trả về hàng chờ</SelectItem>
                {telesales
                  .filter((t) => t.id !== Number(fromId))
                  .map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {t.displayName}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <Button
          onClick={recall}
          disabled={pending || !from || from.pending === 0}
          className="w-full sm:w-auto"
        >
          {pending ? <LoaderCircle className="animate-spin" /> : <Undo2 />}
          {from
            ? `Thu hồi ${from.pending} lead của ${from.displayName}`
            : "Thu hồi"}
        </Button>
      </CardContent>
    </Card>
  );
}
