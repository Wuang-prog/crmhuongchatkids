import { cn } from "@/lib/utils";

/**
 * SĐT — field quan trọng nhất với telesale (bấm gọi ngay). Dùng CHUNG mọi nơi để
 * SĐT hiển thị NHẤT QUÁN: luôn mono + tabular-nums (số thẳng cột), tracking gọn.
 *
 * variant:
 *  - "chip" (mặc định): tint primary nhẹ = tín hiệu "actionable" — card kanban / card
 *    lead mobile / màn "Của tôi".
 *  - "plain": không nền, hợp bảng dày (leads desktop / đối soát / bán hàng) — vẫn mono +
 *    tabular-nums để cột số thẳng hàng.
 *  - "muted": nhỏ, mờ — ngữ cảnh phụ (dialog xác nhận xóa, danh sách chăm sóc phụ).
 */
export function PhoneChip({
  phone,
  variant = "chip",
  className,
}: {
  phone: string;
  variant?: "chip" | "plain" | "muted";
  className?: string;
}) {
  const base = "font-mono tabular-nums tracking-tight";
  if (variant === "plain") {
    return (
      <span
        className={cn(base, "text-foreground text-sm font-medium", className)}
      >
        {phone}
      </span>
    );
  }
  if (variant === "muted") {
    return (
      <span className={cn(base, "text-muted-foreground text-xs", className)}>
        {phone}
      </span>
    );
  }
  return (
    <span
      className={cn(
        base,
        "bg-primary/8 text-primary inline-flex w-fit items-center rounded-md px-1.5 py-0.5 text-xs font-medium",
        className,
      )}
    >
      {phone}
    </span>
  );
}
