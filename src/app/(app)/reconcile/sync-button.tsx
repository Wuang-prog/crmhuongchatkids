"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/**
 * Nút đồng bộ đơn Nhanh (khớp SĐT lead CRM) về đối soát COD. Admin/QL.
 * Gọi POST /api/nhanh/sync-orders → kéo đơn từ Nhanh, upsert, rồi refresh trang.
 */
export function SyncNhanhButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);

  function sync() {
    setBusy(true);
    startTransition(async () => {
      try {
        const res = await fetch("/api/nhanh/sync-orders", { method: "POST" });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || j.ok === false) {
          toast.error(
            j.reason === "nhanh_not_configured"
              ? "Chưa cấu hình API Nhanh."
              : `Đồng bộ lỗi (${j.error ?? res.status}).`,
          );
        } else {
          const tomTat = `khớp ${j.matched ?? 0} đơn (thêm ${j.inserted ?? 0}, cập nhật ${j.updated ?? 0}) từ ${j.scanned ?? 0} đơn Nhanh`;
          const successPart = (j.successOrders ?? 0) > 0
            ? ` ✅ ${j.successOrders} đơn thành công`
            : "";
          const leadsPart = (j.leadsCreated ?? 0) > 0
            ? ` · tạo ${j.leadsCreated} lead mới`
            : "";
          // Quét chạm trần cửa sổ/trang = CÒN ĐƠN CHƯA ĐỌC TỚI. Báo cảnh báo chứ không
          // báo "xong" — nếu không người dùng tin /reconcile đã đủ tiền, trong khi phần
          // bị cắt không bao giờ hiện ra.
          if (j.partial) {
            toast.warning(`Đồng bộ THIẾU · ${tomTat}${successPart}${leadsPart}`, {
              description: `${j.partialNote ?? "Chạm trần quét."} Thu hẹp kỳ lọc rồi đồng bộ lại để lấy nốt.`,
              duration: 12_000,
            });
          } else {
            toast.success(`Đồng bộ xong · ${tomTat}${successPart}${leadsPart}.`);
          }
          router.refresh();
        }
      } catch {
        toast.error("Không gọi được đồng bộ.");
      } finally {
        setBusy(false);
      }
    });
  }

  const loading = busy || pending;
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={sync}
      disabled={loading}
      className="h-9 pointer-coarse:min-h-11"
    >
      {loading ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
      Đồng bộ đơn Nhanh
    </Button>
  );
}
