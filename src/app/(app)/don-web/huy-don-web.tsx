"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, LoaderCircle, RotateCcw } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { huyDonWeb, khoiPhucDonWeb } from "./actions";

const LY_DO = ["Khách đổi ý, không mua nữa", "Trùng đơn", "Đặt thử", "Không liên lạc được", "Sai thông tin"];

/** HỦY ĐƠN WEB (10/11/2026): admin + quản lý. Đơn chuyển sang mục "Đã hủy", khôi phục được. Không đụng đơn Nhanh. */
export function NutHuyDonWeb({ leadId, ma }: { leadId: number; ma: string }) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [chon, setChon] = useState(LY_DO[0]);
  const [them, setThem] = useState("");
  const [dang, start] = useTransition();
  const lyDo = [chon, them.trim()].filter(Boolean).join(" — ");
  return (
    <Dialog open={mo} onOpenChange={setMo}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive h-7 px-2 text-xs">
          <Ban className="size-3.5" /> Hủy đơn
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Hủy đơn web {ma}?</DialogTitle>
          <DialogDescription>
            Đơn chuyển sang mục &quot;Đã hủy&quot;, không còn ở &quot;Chưa xử lý&quot; và không tính vào giá trị đơn web, doanh thu đối tác. Khôi phục được.
            Đơn trên Nhanh (nếu có) không bị hủy theo.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Lý do hủy">
            {LY_DO.map((x) => (
              <button
                key={x}
                type="button"
                role="radio"
                aria-checked={chon === x}
                onClick={() => setChon(x)}
                className={`rounded-full border px-3 py-1.5 text-sm ${chon === x ? "border-primary bg-primary/10 text-primary font-medium" : "border-border hover:bg-muted"}`}
              >
                {x}
              </button>
            ))}
          </div>
          <Input value={them} onChange={(e) => setThem(e.target.value)} placeholder="Ghi thêm (không bắt buộc)" maxLength={200} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setMo(false)}>
            Thôi
          </Button>
          <Button
            variant="destructive"
            disabled={dang}
            onClick={() =>
              start(async () => {
                const r = await huyDonWeb(leadId, lyDo);
                if (!r.ok) return void toast.error(r.loi);
                toast.success(`Đã hủy đơn ${ma}`);
                setMo(false);
                router.refresh();
              })
            }
          >
            {dang ? <LoaderCircle className="animate-spin" /> : <Ban />} Hủy đơn
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NutKhoiPhucDonWeb({ leadId, ma }: { leadId: number; ma: string }) {
  const router = useRouter();
  const [dang, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      className="h-7 px-2 text-xs"
      disabled={dang}
      onClick={() =>
        start(async () => {
          const r = await khoiPhucDonWeb(leadId);
          if (!r.ok) return void toast.error(r.loi);
          toast.success(`Đã khôi phục đơn ${ma}`);
          router.refresh();
        })
      }
    >
      {dang ? <LoaderCircle className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />} Khôi phục
    </Button>
  );
}
