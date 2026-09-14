"use client";

import { Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Nút bấm-để-gọi: mở `tel:` và ghi activity 'goi' (fire-and-forget).
 *
 * Dùng ở MỌI danh sách lead (/my, /leads, /queue, chăm sóc) — sale làm việc trên điện
 * thoại, mỗi lead phải mở thêm 1 trang mới bấm gọi được là +2 chạm mỗi cuộc.
 * `stopPropagation`: nút thường nằm trong thẻ có <Link>/<label> bọc ngoài (card lead,
 * ô chọn ở hàng chờ) — không chặn thì bấm Gọi lại mở trang chi tiết / tick checkbox.
 */
export function CallButton({
  leadId,
  phone,
  size = "default",
  variant,
  className,
}: {
  leadId: number;
  phone: string;
  size?: "default" | "sm" | "lg" | "icon" | "icon-touch";
  variant?: "default" | "outline" | "secondary" | "ghost";
  className?: string;
}) {
  return (
    <Button asChild size={size} variant={variant} className={cn(className)}>
      <a
        href={`tel:${phone}`}
        onClick={(e) => {
          e.stopPropagation();
          fetch(`/api/leads/${leadId}/call`, { method: "POST" }).catch(() => {});
        }}
        aria-label={`Gọi ${phone}`}
        title={`Gọi ${phone}`}
      >
        <Phone />
        {/* Nút to (đứng một mình trên trang khách) thì in luôn SỐ: người dùng nhìn
            nút biết gọi số nào, và đọc số cho đồng nghiệp không phải dò lên đầu trang. */}
        {size === "lg" ? `Gọi ${phone}` : !size.startsWith("icon") && "Gọi"}
      </a>
    </Button>
  );
}
