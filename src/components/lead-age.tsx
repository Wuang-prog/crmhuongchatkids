"use client";

import { AlarmClock, TriangleAlert } from "lucide-react";
import { useNow } from "@/hooks/use-now";
import {
  ageLabel,
  ageMinutes,
  ageTone,
  isSlaStatus,
  type AgeTone,
} from "@/lib/lead-age";
import type { LeadStatusValue } from "@/lib/status-meta";
import { cn } from "@/lib/utils";

const TONE_CLS: Record<AgeTone, string> = {
  fresh: "bg-status-chot/12 text-status-chot",
  warm: "bg-accent-warm/14 text-accent-warm",
  late: "bg-status-bo/12 text-status-bo",
  forgotten:
    "bg-status-bo/22 text-status-bo font-semibold ring-1 ring-status-bo/45",
};

/**
 * ĐỒNG HỒ SLA "lead về X phút trước" — thẻ màu đổi theo tuổi lead (<5' xanh · 5-30'
 * vàng · >30' đỏ · >24h đỏ đậm + "bỏ quên"). Tự nhích mỗi phút để sale thấy nó ĐANG
 * chạy chứ không phải con số chết.
 *
 * `suppressHydrationWarning`: server và máy sale không cùng một đồng hồ (lệch vài
 * giây/phút là chuyện thường), nên chuỗi render 2 bên có thể khác — đây là khác biệt
 * CÓ CHỦ ĐÍCH, không phải bug đánh dấu cần cảnh báo.
 */
export function LeadAge({
  at,
  status,
  touched,
  prefix = "về",
  className,
}: {
  /** Mốc lead về tay người xử lý: `assigned_at` (đã chia) hoặc `created_at`. */
  at: string | Date;
  /** Lead đã đóng (chốt/lên đơn/bỏ) thì không bấm giờ nữa — chỉ hiện mờ. */
  status?: LeadStatusValue;
  /**
   * Đã có người gọi/ghi chú lần nào chưa. ĐÃ đụng vào thì đồng hồ TẮT báo động (vẫn
   * hiện tuổi lead, nhưng mờ): lead `hen_lai` chia từ 3 hôm trước mà hẹn tuần sau
   * KHÔNG phải "bỏ quên" — tô đỏ nó là báo động giả, vài ngày là sale ngừng tin màu.
   * Khớp đúng định nghĩa `bo_quen` đang dùng ở bộ lọc nhanh & dashboard.
   */
  touched?: boolean;
  prefix?: string;
  className?: string;
}) {
  // Mốc "bây giờ" đến từ đồng hồ chung (1 interval cho cả trang) — tuổi lead là giá
  // trị DẪN XUẤT lúc render, không phải state riêng phải đi đồng bộ.
  const now = useNow();
  const minutes = ageMinutes(at, now);
  const label = ageLabel(minutes);
  // "nhận vừa xong trước" là câu hỏng (soi trên điện thoại 14/09/2026) — dưới 1 phút
  // thì nói "nhận vừa xong", còn lại "nhận 3 phút trước".
  const chu = minutes < 1 ? `${prefix} ${label}` : `${prefix} ${label} trước`;
  if (!isSlaStatus(status) || touched) {
    return (
      <span
        suppressHydrationWarning
        className={cn(
          "text-muted-foreground/70 inline-block text-xs",
          className,
        )}
      >
        {chu}
      </span>
    );
  }

  const tone = ageTone(minutes);
  return (
    <span
      suppressHydrationWarning
      className={cn(
        "inline-flex w-fit items-center gap-1 rounded-md px-1.5 py-0.5 text-xs tabular-nums",
        TONE_CLS[tone],
        className,
      )}
      title={
        tone === "forgotten"
          ? "Lead về quá 24 giờ mà chưa xong việc — tiền quảng cáo đang nằm chết"
          : undefined
      }
    >
      {tone === "forgotten" ? (
        <TriangleAlert className="size-3 shrink-0" aria-hidden />
      ) : (
        <AlarmClock className="size-3 shrink-0" aria-hidden />
      )}
      {chu}
      {tone === "forgotten" && " · bỏ quên"}
    </span>
  );
}
