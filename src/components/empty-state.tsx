import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Trạng thái RỖNG chuẩn dùng chung — icon tint tròn + tiêu đề + mô tả + hành động tùy
 * chọn. Đồng bộ mọi danh sách trống (không còn mỗi màn một câu "Chưa có…" trần).
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "border-border/70 flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center",
        className,
      )}
    >
      {Icon && (
        <span className="from-muted to-muted/40 text-muted-foreground mb-3 flex size-12 items-center justify-center rounded-full bg-gradient-to-b shadow-[inset_0_1px_0_oklch(1_0_0/0.06)] ring-1 ring-inset ring-white/5">
          <Icon className="size-5" aria-hidden />
        </span>
      )}
      <p className="font-medium">{title}</p>
      {description && (
        <p className="text-muted-foreground mt-1 max-w-sm text-sm text-balance">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
