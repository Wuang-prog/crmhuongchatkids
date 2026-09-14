import { Skeleton } from "@/components/ui/skeleton";

/**
 * KHUNG CHỜ CHUNG cho các trang báo cáo / cài đặt.
 *
 * Không có `loading.tsx`, Next chặn điều hướng cho tới khi server trả xong: người dùng bấm
 * vào menu rồi màn hình ĐỨNG IM vài giây, tưởng máy treo nên bấm lại. Có khung này thì
 * chuyển trang phản hồi tức thì. Bố cục cố ý mô phỏng đúng hình dạng trang thật (tiêu đề →
 * ô lọc → ô số → bảng) để lúc dữ liệu về không bị nhảy giật.
 */
export function PageSkeleton({
  /** Số ô thống kê ở đầu trang (0 = không có). */
  tiles = 4,
  /** Số dòng bảng giả. */
  rows = 8,
  /** Có hàng bộ lọc phía trên bảng không. */
  filters = true,
}: {
  tiles?: number;
  rows?: number;
  filters?: boolean;
}) {
  return (
    <div className="space-y-4">
      {/* Tiêu đề trang */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-xl" />
          <div className="space-y-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-3.5 w-52" />
          </div>
        </div>
        <Skeleton className="h-8 w-24" />
      </div>

      {filters && <Skeleton className="h-[62px] w-full rounded-lg" />}

      {tiles > 0 && (
        <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
          {Array.from({ length: tiles }).map((_, i) => (
            <Skeleton key={i} className="h-[76px] rounded-xl" />
          ))}
        </div>
      )}

      {/* Máy tính: khung bảng. Điện thoại: thẻ dọc — khớp cách các trang thật đổi bố cục. */}
      <div className="border-border hidden rounded-lg border p-3 md:block">
        <div className="space-y-3.5">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-2 md:hidden">
        {Array.from({ length: Math.min(rows, 6) }).map((_, i) => (
          <Skeleton key={i} className="h-[84px] w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}
