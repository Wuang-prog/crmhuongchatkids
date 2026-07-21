import { cn } from "@/lib/utils";

/**
 * Nhãn nhóm (eyebrow) CHUẨN dùng chung — sans, uppercase, tracking nhẹ. Thay các nhãn
 * ad-hoc trước đây (chỗ mono chỗ sans, tracking lệch) để phân cấp nhất quán toàn app.
 */
export function SectionLabel({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "text-muted-foreground/70 text-[11px] font-semibold tracking-[0.04em] uppercase",
        className,
      )}
    >
      {children}
    </p>
  );
}
