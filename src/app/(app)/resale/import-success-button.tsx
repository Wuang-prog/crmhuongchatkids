"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDateTime, timeAgo } from "@/lib/format";

type ImportResult = {
  ok?: boolean;
  reason?: string;
  error?: string;
  scanned?: number;
  successOrders?: number;
  skippedNoPhone?: number;
  customers?: number;
  leadsCreated?: number;
  leadsLinked?: number;
  leadsUpgraded?: number;
  ordersInserted?: number;
  ordersUpdated?: number;
  partial?: boolean;
  partialNote?: string;
  nextFrom?: string;
  rangeFrom?: string;
  rangeTo?: string;
};

/** Số lượt gọi tối đa 1 lần bấm — chặn vòng lặp vô hạn nếu server trả nextFrom đứng yên. */
const MAX_LUOT = 40;

const LOI_VIET = {
  nhanh_not_configured: "Chưa cấu hình API Nhanh.",
  wrong_project: "Đơn Nhanh chỉ đổ vào job HCMAB — hãy chuyển sang job đó rồi bấm lại.",
  forbidden: "Chỉ quản lý/admin mới import được.",
} as Record<string, string>;

/**
 * Kéo đơn Nhanh trạng thái Thành công → gộp vào lead cùng SĐT (hoặc tạo lead mới) rồi đổ
 * vào hàng chờ chia resale. Mỗi lượt gọi server quét ~180 ngày; component tự gọi tiếp cho
 * tới khi hết lịch sử để QL chỉ phải bấm 1 lần.
 */
export function ImportNhanhSuccessButton({
  lastSyncAt,
}: {
  lastSyncAt?: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [tienDo, setTienDo] = useState<string | null>(null);
  const [conThieuTu, setConThieuTu] = useState<string | null>(null);
  const dangChay = useRef(false);

  function runImport(from?: string) {
    if (dangChay.current) return;
    dangChay.current = true;
    setBusy(true);
    startTransition(async () => {
      const tong = {
        successOrders: 0,
        skippedNoPhone: 0,
        customers: 0,
        leadsCreated: 0,
        leadsLinked: 0,
        leadsUpgraded: 0,
        ordersInserted: 0,
        ordersUpdated: 0,
      };
      let cursor = from;
      let luot = 0;
      let ghiChuThieu: string | undefined;
      // Biến local: đọc state ngay sau khi setState vẫn ra giá trị CŨ (closure).
      let conThieu: string | null = null;

      try {
        while (luot < MAX_LUOT) {
          luot++;
          const res = await fetch("/api/nhanh/import-success", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(cursor ? { from: cursor } : {}),
          });
          const j = (await res.json().catch(() => ({}))) as ImportResult;

          if (!res.ok || j.ok === false) {
            const ma = j.error ?? j.reason ?? String(res.status);
            toast.error(LOI_VIET[ma] ?? `Import lỗi (${ma}).`);
            return;
          }

          tong.successOrders += j.successOrders ?? 0;
          tong.skippedNoPhone += j.skippedNoPhone ?? 0;
          tong.customers += j.customers ?? 0;
          tong.leadsCreated += j.leadsCreated ?? 0;
          tong.leadsLinked += j.leadsLinked ?? 0;
          tong.leadsUpgraded += j.leadsUpgraded ?? 0;
          tong.ordersInserted += j.ordersInserted ?? 0;
          tong.ordersUpdated += j.ordersUpdated ?? 0;
          if (j.partialNote) ghiChuThieu = j.partialNote;

          // Hết lịch sử, hoặc server không tiến thêm được → dừng.
          if (!j.nextFrom || j.nextFrom === cursor) {
            conThieu = j.partial && j.nextFrom ? j.nextFrom : null;
            break;
          }
          cursor = j.nextFrom;
          setTienDo(`Đang quét tới ${cursor}… (đã thêm ${tong.ordersInserted} đơn)`);
          if (luot >= MAX_LUOT) conThieu = cursor;
        }
        setConThieuTu(conThieu);

        const tomTat = [
          `${tong.successOrders} đơn thành công`,
          `${tong.customers} khách`,
          `tạo ${tong.leadsCreated} lead mới`,
          `gộp ${tong.leadsLinked} lead cũ`,
          tong.leadsUpgraded ? `nâng ${tong.leadsUpgraded} lead chưa chốt` : null,
          `thêm ${tong.ordersInserted} đơn`,
          tong.ordersUpdated ? `cập nhật ${tong.ordersUpdated}` : null,
        ]
          .filter(Boolean)
          .join(" · ");

        if (conThieu) {
          toast.warning(`Import chưa hết · ${tomTat}`, {
            description: `${ghiChuThieu ?? "Chạm trần quét."} Bấm lại để chạy tiếp.`,
            duration: 14_000,
          });
        } else {
          // Đơn Nhanh không lưu SĐT khách thì resale không gọi được — nói thẳng số bị
          // bỏ thay vì báo "xong" trơn, kẻo QL tưởng đã kéo đủ.
          const boQua = tong.skippedNoPhone
            ? ` Bỏ qua ${tong.skippedNoPhone} đơn không có SĐT khách trên Nhanh.`
            : "";
          toast.success(`Import xong · ${tomTat}.`, {
            description: `Lead nằm ở hàng chờ Chưa gán resale — chia tay bên dưới.${boQua}`,
            duration: 10_000,
          });
        }
        router.refresh();
      } catch {
        toast.error("Không gọi được import Nhanh (mạng hoặc hết giờ chờ).");
      } finally {
        setTienDo(null);
        setBusy(false);
        dangChay.current = false;
      }
    });
  }

  const loading = busy || pending;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => runImport(conThieuTu ?? undefined)}
          disabled={loading}
          className="h-9 pointer-coarse:min-h-11"
        >
          {loading ? <LoaderCircle className="animate-spin" /> : <Download />}
          {conThieuTu ? `Import tiếp từ ${conThieuTu}` : "Import đơn Nhanh thành công"}
        </Button>
        <p className="text-muted-foreground text-xs">
          Kéo toàn bộ đơn <b>Thành công</b> từ Nhanh (kể cả chưa có trong CRM) → hàng chờ chia
          resale. Khách đã có trong CRM thì gộp vào lead cũ, ghi rõ đã mua mấy đơn.
        </p>
      </div>
      {tienDo && (
        <p className="text-muted-foreground text-xs tabular-nums">{tienDo}</p>
      )}
      {lastSyncAt && (
        <p className="text-muted-foreground/60 text-[11px]">
          Tự động đồng bộ mỗi ngày (2:00 sáng). Lần gần nhất:{" "}
          <span title={formatDateTime(new Date(lastSyncAt))}>
            {timeAgo(lastSyncAt)}
          </span>
        </p>
      )}
    </div>
  );
}
