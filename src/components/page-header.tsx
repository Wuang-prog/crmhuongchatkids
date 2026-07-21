import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Header trang CHUẨN dùng chung — tiêu đề (icon + h1) + mô tả + cụm hành động bên phải.
 * Đồng bộ mọi màn (dashboard/leads/reports/reconcile…) để "khung" đọc như một sản phẩm
 * SaaS, không phải mỗi trang một kiểu. Trên mobile: hành động xuống dòng, tự wrap.
 */
export function PageHeader({
  icon: Icon,
  title,
  description,
  actions,
  className,
}: {
  icon?: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-end justify-between gap-x-3 gap-y-2",
        className,
      )}
    >
      <div className="min-w-0">
        <h1 className="font-heading flex items-center gap-2 text-xl font-semibold tracking-tight">
          {Icon && <Icon className="text-primary size-5 shrink-0" aria-hidden />}
          <span className="min-w-0 truncate">{title}</span>
        </h1>
        {description && (
          <p className="text-muted-foreground mt-1 text-sm">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}
