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
        "hc-panel flex flex-col items-center justify-center border-dashed px-4 py-8 text-center",
        className,
      )}
    >
      {Icon && (
        <span className="mb-2 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/18 ring-inset">
          <Icon className="size-4" aria-hidden />
        </span>
      )}
      <p className="font-medium">{title}</p>
      {description && (
        <p className="text-muted-foreground mt-1 max-w-sm text-xs text-balance">
          {description}
        </p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
