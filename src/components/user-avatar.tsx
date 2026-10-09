import { identityTintStyle } from "@/lib/identity-colors";
import { cn } from "@/lib/utils";
import { AnhAvatar } from "@/components/anh-avatar";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Avatar chữ cái đầu, nền màu ĐỊNH DANH sinh từ tên (tint + chữ cùng màu → AA).
 * seed mặc định = name để cùng 1 người luôn ra 1 màu.
 */
export function UserAvatar({
  name,
  seed,
  className,
  src,
}: {
  name: string;
  seed?: string | number;
  className?: string;
  /** Ảnh thật (khách — 09/10/2026). Không có / ảnh lỗi → chữ cái đầu. */
  src?: string | null;
}) {
  const chu = (
    <span
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold",
        className,
      )}
      style={identityTintStyle(seed ?? name)}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
  return src ? <AnhAvatar src={src} className={className} duPhong={chu} /> : chu;
}
