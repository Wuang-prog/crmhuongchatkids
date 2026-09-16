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
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-2",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon && (
          <span
            className="bg-primary text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-lg shadow-[0_8px_18px_-13px_color-mix(in_oklab,var(--primary)_85%,black)] ring-1 ring-inset ring-white/15"
            aria-hidden
          >
            <Icon className="size-4" />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="font-heading text-foreground truncate text-lg font-bold tracking-tight">
            {title}
          </h1>
          {description && (
            <p className="text-muted-foreground mt-0.5 line-clamp-1 text-xs font-medium">
              {description}
            </p>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-1.5">{actions}</div>
      )}
    </div>
  );
}
