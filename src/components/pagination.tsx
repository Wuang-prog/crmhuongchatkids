import Link from "next/link";
import { Button } from "@/components/ui/button";

/**
 * Phân trang dùng chung (1 2 3 … N) cho các trang nhiều dữ liệu — mỗi trang gọn, không
 * phải cuộn dài. hrefFor(p) sinh URL trang p (giữ nguyên bộ lọc/kỳ hiện tại).
 */
export function Pagination({
  page,
  totalPages,
  hrefFor,
  className,
}: {
  page: number;
  totalPages: number;
  hrefFor: (p: number) => string;
  className?: string;
}) {
  if (totalPages <= 1) return null;
  const shown = Array.from({ length: totalPages }, (_, i) => i + 1).filter(
    (p) => p === 1 || p === totalPages || Math.abs(p - page) <= 2,
  );
  return (
    <div
      className={
        "mt-3 flex flex-wrap items-center justify-center gap-1 " + (className ?? "")
      }
    >
      {shown.map((p, idx, arr) => (
        <span key={p} className="flex items-center gap-1">
          {idx > 0 && arr[idx - 1] !== p - 1 && (
            <span className="text-muted-foreground px-1">…</span>
          )}
          <Button
            asChild
            size="sm"
            variant={p === page ? "default" : "ghost"}
            className="min-w-9 pointer-coarse:min-h-11"
          >
            <Link href={hrefFor(p)}>{p}</Link>
          </Button>
        </span>
      ))}
    </div>
  );
}
