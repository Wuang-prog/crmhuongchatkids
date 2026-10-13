"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Minus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { phatNhanSu, xoaPhat } from "./actions";

/** Form trừ điểm (admin) — 14/10/2026. */
export function PhatClient({
  projectId,
  nguoi,
  loaiLoi,
}: {
  projectId: number;
  nguoi: { id: number; ten: string; vaiTro: string }[];
  loaiLoi: string[];
}) {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [diem, setDiem] = useState("");
  const [loai, setLoai] = useState("");
  const [lyDo, setLyDo] = useState("");
  const [dang, start] = useTransition();
  const so = Number(diem.replace(/\D/g, "")) || 0;

  function tru() {
    const ten = nguoi.find((n) => String(n.id) === userId)?.ten ?? "";
    if (!window.confirm(`Trừ ${so.toLocaleString("vi-VN")} điểm (= ${(so * 1000).toLocaleString("vi-VN")}₫) của ${ten}?`)) return;
    start(async () => {
      const r = await phatNhanSu({ projectId, userId: Number(userId), diem, loai, lyDo });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Đã trừ ${so.toLocaleString("vi-VN")} điểm của ${ten}`);
      setDiem("");
      setLoai("");
      setLyDo("");
      router.refresh();
    });
  }

  return (
    <section className="hc-panel space-y-3 p-3">
      <h2 className="font-heading text-sm font-semibold">Trừ điểm nhân sự</h2>
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
        <div className="space-y-1">
          <Label htmlFor="nguoi">Nhân sự *</Label>
          <select
            id="nguoi"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            className="border-input bg-card h-9 w-full rounded-lg border px-2 text-sm pointer-coarse:h-11"
          >
            <option value="">— Chọn người —</option>
            {nguoi.map((n) => (
              <option key={n.id} value={n.id}>
                {n.ten} · {n.vaiTro}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="diem">Số điểm trừ *</Label>
          <Input id="diem" inputMode="numeric" placeholder="VD 50" value={diem} onChange={(e) => setDiem(e.target.value)} />
          <p className="text-muted-foreground text-xs">{so > 0 ? `= ${(so * 1000).toLocaleString("vi-VN")}₫` : "100 điểm = 100.000₫"}</p>
        </div>
      </div>
      <div className="space-y-1">
        <Label>Lỗi</Label>
        <div className="flex flex-wrap gap-1.5">
          {loaiLoi.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLoai(loai === l ? "" : l)}
              className={cn("rounded-md border px-2 py-1 text-xs", loai === l ? "border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300" : "hover:bg-muted/50")}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="lydo">Lý do cụ thể *</Label>
        <Textarea id="lydo" rows={2} value={lyDo} onChange={(e) => setLyDo(e.target.value)} placeholder="VD: 3 khách D7 hôm 13/10 không gọi, không ghi chú" />
      </div>
      <Button type="button" variant="destructive" onClick={tru} disabled={dang || !userId || so <= 0 || lyDo.trim().length < 3}>
        {dang ? <LoaderCircle className="animate-spin" /> : <Minus />} Trừ điểm
      </Button>
    </section>
  );
}

export function XoaPhatNut({ projectId, id }: { projectId: number; id: number }) {
  const router = useRouter();
  const [dang, start] = useTransition();
  return (
    <button
      type="button"
      aria-label="Xoá lần trừ điểm"
      title="Xoá (trừ nhầm)"
      disabled={dang}
      onClick={() => {
        if (!window.confirm("Xoá lần trừ điểm này?")) return;
        start(async () => {
          const r = await xoaPhat({ projectId, id });
          if (!r.ok) return void toast.error(r.error);
          router.refresh();
        });
      }}
      className="text-muted-foreground hover:text-rose-600 shrink-0"
    >
      {dang ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
    </button>
  );
}
