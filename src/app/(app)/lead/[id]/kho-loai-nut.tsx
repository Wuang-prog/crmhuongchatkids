"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, LoaderCircle } from "lucide-react";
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
import { chuyenKhoLoai, raKhoLoai } from "./kho-loai-actions";

const LY_DO = [
  "Không còn nhu cầu",
  "Đã mua nơi khác",
  "Sai số / thuê bao",
  "Không nghe máy nhiều lần",
  "Từ chối, không muốn được gọi",
];

/** Băng báo đầu hồ sơ khi khách đang ở kho loại (+ nút đưa ra nếu có quyền). */
export function BangKhoLoai({
  leadId,
  lyDo,
  luc,
  nguoi,
  coQuyen,
}: {
  leadId: number;
  lyDo: string | null;
  luc: string;
  nguoi: string | null;
  coQuyen: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-300 bg-zinc-100 p-3 text-sm text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-100">
      <Archive className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <b>Khách đang ở kho loại</b> — {lyDo || "không ghi lý do"} · {luc}
        {nguoi ? ` · ${nguoi}` : ""}. Không hiện ở việc cần gọi, hàng chờ, chăm sóc, chiến dịch. Khách nhắn hoặc đặt lại sẽ tự ra.
      </span>
      {coQuyen && (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await raKhoLoai(leadId);
              if (!r.ok) return void toast.error(r.error);
              toast.success("Đã đưa khách ra khỏi kho loại");
              router.refresh();
            })
          }
        >
          {pending ? <LoaderCircle className="animate-spin" /> : <ArchiveRestore />}
          Đưa ra khỏi kho loại
        </Button>
      )}
    </div>
  );
}

/** Nút "Chuyển kho loại" + chọn lý do. */
export function NutChuyenKhoLoai({ leadId }: { leadId: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [chon, setChon] = useState<string>(LY_DO[0]);
  const [them, setThem] = useState("");
  const [pending, start] = useTransition();
  const lyDo = [chon, them.trim()].filter(Boolean).join(" — ");
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="w-full pointer-coarse:min-h-11">
          <Archive />
          Chuyển kho loại
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Chuyển khách vào kho loại</DialogTitle>
          <DialogDescription>
            Khách sẽ ẩn khỏi việc cần gọi, hàng chờ, chăm sóc và chiến dịch. Tra SĐT vẫn ra, đưa ra lại được.
            Khách nhắn page, đặt web hoặc có đơn mới thì tự ra khỏi kho.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Lý do">
            {LY_DO.map((x) => (
              <button
                key={x}
                type="button"
                role="radio"
                aria-checked={chon === x}
                onClick={() => setChon(x)}
                className={`rounded-full border px-3 py-1.5 text-sm ${
                  chon === x ? "border-primary bg-primary/10 text-primary font-medium" : "border-border hover:bg-muted"
                }`}
              >
                {x}
              </button>
            ))}
          </div>
          <Input value={them} onChange={(e) => setThem(e.target.value)} placeholder="Ghi thêm (không bắt buộc)" maxLength={200} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Thôi
          </Button>
          <Button
            disabled={pending || !lyDo}
            onClick={() =>
              start(async () => {
                const r = await chuyenKhoLoai(leadId, lyDo);
                if (!r.ok) return void toast.error(r.error);
                toast.success("Đã chuyển vào kho loại");
                setOpen(false);
                router.refresh();
              })
            }
          >
            {pending ? <LoaderCircle className="animate-spin" /> : <Archive />}
            Chuyển kho loại
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
