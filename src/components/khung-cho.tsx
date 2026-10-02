import { Skeleton } from "@/components/ui/skeleton";

/**
 * KHUNG CHỜ CHUNG (02/10/2026) — hiện NGAY khi bấm sang trang chưa có loading.tsx riêng, để
 * người dùng thấy app đã nhận lệnh thay vì tưởng treo trong lúc máy chủ dựng trang.
 */
export function KhungCho({ the = 4, dong = 6 }: { the?: number; dong?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Đang tải">
      <div className="space-y-2">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <Skeleton className="h-12 w-full rounded-xl" />
      {the > 0 && (
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {Array.from({ length: the }).map((_, i) => (
            <Skeleton key={i} className="h-[88px] w-full rounded-xl" />
          ))}
        </div>
      )}
      <div className="space-y-2">
        {Array.from({ length: dong }).map((_, i) => (
          <Skeleton key={i} className="h-[64px] w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}
