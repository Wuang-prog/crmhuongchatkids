"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { capNhatDonTuNhanh } from "./actions";

/** Hỏi lại Nhanh đúng đơn này (1 lượt gọi) rồi tải lại trang (10/10/2026). */
export function NutCapNhatNhanh({ id }: { id: number }) {
  const router = useRouter();
  const [dang, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      className="h-9"
      disabled={dang}
      onClick={() =>
        start(async () => {
          const r = await capNhatDonTuNhanh(id);
          if (!r.ok) return void toast.error(r.error);
          toast.success(r.thongBao);
          router.refresh();
        })
      }
    >
      {dang ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} Cập nhật từ Nhanh
    </Button>
  );
}
