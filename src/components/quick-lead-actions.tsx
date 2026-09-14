"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Check,
  LoaderCircle,
  MessageSquarePlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/**
 * Thao tác NHANH ngay trên thẻ lead (danh sách gọi) — không phải mở lead rồi đóng.
 * Sale/telesale gọi 50-100 số/ngày: gọi xong bấm "Hẹn lại / Ghi nhanh / Bỏ" tại chỗ.
 * "Chốt" KHÔNG nằm ở đây vì chốt bắt buộc nhập giá trị thật (mở lead để nhập cho đúng).
 */

/** Ghi chú mẫu 1 chạm — kết quả cuộc gọi hay gặp, khỏi gõ tay lặp lại. */
const NOTE_TEMPLATES = [
  "Không nghe máy",
  "Thuê bao / không liên lạc được",
  "Hẹn gọi lại sau",
  "Đang cân nhắc",
  "Đã tư vấn, chờ quyết định",
  "Từ chối / không có nhu cầu",
];

/**
 * Mốc hẹn nhanh, cố định theo GIỜ VN (không phụ thuộc múi giờ máy — máy lệch tz vẫn hẹn
 * đúng). "Chiều nay" = +3 giờ (tương đối, luôn đúng). "Sáng mai/Ngày kia" = 9h sáng VN,
 * mà 9h VN = 02:00 UTC.
 */
function henNhanh(kind: "chieu" | "mai" | "ngaykia"): string {
  const now = new Date();
  if (kind === "chieu") return new Date(now.getTime() + 3 * 3600_000).toISOString();
  // Ngày hiện tại THEO GIỜ VN (dời +7h rồi đọc phần UTC).
  const vn = new Date(now.getTime() + 7 * 3600_000);
  const addDays = kind === "mai" ? 1 : 2;
  // 9h sáng VN của ngày (VN) + addDays = 02:00 UTC cùng ngày.
  return new Date(
    Date.UTC(
      vn.getUTCFullYear(),
      vn.getUTCMonth(),
      vn.getUTCDate() + addDays,
      2,
      0,
      0,
    ),
  ).toISOString();
}

export function QuickLeadActions({
  leadId,
  className,
}: {
  leadId: number;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState<string | null>(null);

  function run(label: string, fn: () => Promise<Response>) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.ok) {
          setDone(label);
          toast.success(label);
          router.refresh();
          // 03/09/2026 — TRẢ NÚT VỀ SAU 1,5 GIÂY. Trước đây `done` không bao giờ được
          // đặt lại: `router.refresh()` chỉ vẽ lại phía server, component client này giữ
          // nguyên instance nên state sống mãi. Sale bấm "Ghi nhanh → Không nghe máy"
          // (lead vẫn ở moi/dang_goi nên vẫn nằm trong danh sách), muốn bấm tiếp "Hẹn lại
          // chiều nay" thì cả 3 nút đã biến mất, phải F5 cả trang — đúng thứ mà component
          // này sinh ra để tránh. Toast đã báo thành công rồi nên nút về lại là hợp lý.
          setTimeout(() => setDone(null), 1500);
        } else {
          const d = await res.json().catch(() => null);
          // Ưu tiên câu tiếng Việt từ API (vd "Chọn 'Hẹn lại' thì phải có giờ hẹn…").
          toast.error(d?.message ?? loiTiengViet(d?.error, res.status, "Chưa lưu được"));
        }
      } catch {
        toast.error("Lỗi mạng — thử lại.");
      }
    });
  }

  const setStatus = (status: string, henLaiAt?: string, label?: string) =>
    run(label ?? "Đã cập nhật", () =>
      fetch(`/api/leads/${leadId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, ...(henLaiAt ? { henLaiAt } : {}) }),
      }),
    );

  const addNote = (content: string) =>
    run(`Ghi: ${content}`, () =>
      fetch(`/api/leads/${leadId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      }),
    );

  const btn =
    "border-border bg-card text-muted-foreground hover:text-foreground hover:border-primary/40 inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors disabled:opacity-50 pointer-coarse:min-h-11";

  return (
    <div
      className={cn("flex flex-wrap items-center gap-1.5", className)}
      // Nằm trong thẻ có <Link> bọc ngoài → chặn click nổi bọt để bấm nút không mở lead.
      onClick={(e) => e.preventDefault()}
    >
      {pending ? (
        <LoaderCircle className="text-muted-foreground size-3.5 animate-spin" />
      ) : done ? (
        <span className="text-status-chot inline-flex items-center gap-1 text-xs">
          <Check className="size-3.5" /> {done}
        </span>
      ) : (
        <>
          {/* Hẹn lại nhanh */}
          <DropdownMenu>
            <DropdownMenuTrigger className={btn} aria-label="Hẹn gọi lại">
              <CalendarClock className="size-3.5" />
              Hẹn lại
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem
                onClick={() => setStatus("hen_lai", henNhanh("chieu"), "Hẹn lại chiều nay")}
              >
                Chiều nay (+3 giờ)
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setStatus("hen_lai", henNhanh("mai"), "Hẹn lại sáng mai")}
              >
                Sáng mai (9h)
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setStatus("hen_lai", henNhanh("ngaykia"), "Hẹn lại ngày kia")}
              >
                Ngày kia (9h)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Ghi chú mẫu 1 chạm */}
          <DropdownMenu>
            <DropdownMenuTrigger className={btn} aria-label="Ghi chú nhanh">
              <MessageSquarePlus className="size-3.5" />
              Ghi nhanh
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {NOTE_TEMPLATES.map((t) => (
                <DropdownMenuItem key={t} onClick={() => addNote(t)}>
                  {t}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Bỏ (xác nhận nhẹ bằng 2 chạm qua menu) */}
          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(btn, "hover:text-destructive")}
              aria-label="Bỏ lead"
            >
              <X className="size-3.5" />
              Bỏ
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem
                className="text-destructive"
                onClick={() => setStatus("bo", undefined, "Đã bỏ lead")}
              >
                Xác nhận bỏ lead này
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
    </div>
  );
}
