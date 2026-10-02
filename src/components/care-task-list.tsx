"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarClock, Check, PhoneCall, X } from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { Button } from "@/components/ui/button";
import { PhoneChip } from "@/components/phone-chip";
import { formatDate, formatMoney } from "@/lib/format";
import { splitImportCode } from "@/lib/resale-queue";

export type ViecChamRow = {
  id: number;
  leadId: number;
  moc: number;
  nhan: string;
  dueAt: string;
  treNgay: number;
  name: string | null;
  phone: string | null;
  value: number | null;
  deliveredAt: string | null;
  nguoiCham: string | null;
  /** Ghi chú tay gần nhất — /resale có kèm, /my thì không nên để tuỳ chọn. */
  lastNote?: string | null;
};

/**
 * Danh sách việc chăm sau giao hàng (mốc D3/D7/D15/D30/D45/D60).
 *
 * Cố ý KHÔNG tự gán người: khách chưa có người chăm vẫn hiện cho cả đội, ai gọi thì
 * bấm "Đã gọi" và tên người đó được ghi lại. Việc chia khách vẫn do QL làm tay.
 */
export function CareTaskList({ rows }: { rows: ViecChamRow[] }) {
  const router = useRouter();
  // Khoá hiển thị nay theo TỪNG thẻ (`dangLam`), không dùng cờ `pending` chung nữa —
  // cờ chung sẽ khoá cả những thẻ người dùng chưa đụng tới.
  const [, startTransition] = useTransition();
  // KHOÁ THEO TỪNG THẺ (Set), không phải một ô nhớ duy nhất (03/09/2026).
  // Trước đây `dangLam` chỉ giữ MỘT id: bấm "Đã gọi" thẻ A rồi bấm tiếp thẻ B là thẻ A
  // mở khoá giữa chừng trong khi request của nó còn đang bay → bấm lại thẻ A lần nữa là
  // ghi thêm một dòng nhật ký trùng. CSKH bấm liên tiếp nhiều thẻ là chuyện thường.
  const [dangLam, setDangLam] = useState<Set<number>>(new Set());
  // ẨN NGAY thẻ vừa ghi xong (03/10/2026 — chủ: "load rất lâu"): trước đây thẻ nằm khoá
  // tới khi router.refresh() tải lại cả trang (1-3s trên 4G). Refresh vẫn chạy ngầm để số
  // đếm khác cập nhật; thẻ thì biến mất ngay nên không ai bấm lại lần hai.
  const [daXong, setDaXong] = useState<Set<number>>(new Set());

  function danhDau(id: number, status: "xong" | "bo_qua") {
    setDangLam((s) => new Set(s).add(id));
    startTransition(async () => {
      const res = await fetch(`/api/care-tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        // KHÔNG mở khoá nút khi thành công. Trước đây setDangLam(null) chạy ngay đây, nên
        // nút sáng lại trong lúc router.refresh() còn đang chạy (1-3 giây trên 4G) mà thẻ
        // vẫn nằm nguyên trên màn → người chăm tưởng chưa ăn, bấm lần hai, ghi thêm một
        // dòng nhật ký trùng. Cứ để khoá cho tới khi refresh gỡ thẻ đi.
        toast.success(status === "xong" ? "Đã ghi nhận đã chăm" : "Đã bỏ qua mốc này");
        setDaXong((s) => new Set(s).add(id));
        router.refresh();
      } else {
        // Chỉ mở khoá THẺ NÀY khi lỗi, các thẻ khác đang bay vẫn giữ nguyên khoá.
        setDangLam((s) => {
          const m = new Set(s);
          m.delete(id);
          return m;
        });
        const d = await res.json().catch(() => null);
        toast.error(
          d?.error === "not_your_lead"
            ? "Khách này đang do người khác chăm."
            : loiTiengViet(d?.error, res.status, "Chưa lưu được"),
        );
      }
    });
  }

  return (
    <div className="hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
      {rows.filter((v) => !daXong.has(v.id)).map((v) => {
        const { code, name } = splitImportCode(v.name);
        return (
          <div
            key={v.id}
            className="hc-panel hc-lift h-full p-3"
            style={{
              borderLeftColor:
                v.treNgay >= 2 ? "var(--destructive)" : "var(--accent-warm)",
              borderLeftWidth: 3,
            }}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Link
                href={`/lead/${v.leadId}`}
                className="hover:text-primary font-medium underline-offset-2 hover:underline"
              >
                {name}
              </Link>
              <span className="bg-accent-warm/15 text-accent-warm rounded px-1.5 py-0.5 text-[11px] font-semibold">
                Ngày {v.moc}
              </span>
              {v.treNgay >= 2 && (
                <span className="text-destructive text-[11px] font-medium">
                  trễ {v.treNgay} ngày
                </span>
              )}
            </div>
            {code && (
              <span className="text-muted-foreground font-mono text-[10px]">
                {code}
              </span>
            )}
            {v.phone && (
              <div className="mt-0.5">
                <PhoneChip leadId={v.leadId} phone={v.phone} variant="plain" />
              </div>
            )}
            <p className="mt-1 text-xs">
              <PhoneCall className="text-accent-warm mr-1 inline size-3" aria-hidden />
              {v.nhan}
            </p>
            <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
              <span>Đơn đầu: {formatMoney(v.value)}</span>
              <span>
                <CalendarClock className="mr-0.5 inline size-3" aria-hidden />
                Giao: {formatDate(v.deliveredAt)}
              </span>
              <span>{v.nguoiCham ? `Chăm: ${v.nguoiCham}` : "Chưa có người chăm"}</span>
            </div>
            {v.lastNote && (
              <p className="text-muted-foreground mt-1 truncate text-xs italic">
                {v.lastNote}
              </p>
            )}
            <div className="mt-2 flex gap-2">
              <Button
                size="sm"
                className="h-7 text-xs pointer-coarse:h-11 pointer-coarse:px-3"
                disabled={dangLam.has(v.id)}
                onClick={() => danhDau(v.id, "xong")}
              >
                <Check className="size-3.5" />
                Đã gọi
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs pointer-coarse:h-11 pointer-coarse:px-3"
                disabled={dangLam.has(v.id)}
                onClick={() => danhDau(v.id, "bo_qua")}
              >
                <X className="size-3.5" />
                Bỏ qua
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
