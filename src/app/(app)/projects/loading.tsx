import { Skeleton } from "@/components/ui/skeleton";

// Skeleton lúc tải trang Project & webhook — trang admin query nhiều (project + config
// ads/nhanh). Khớp bố cục: tiêu đề + các thẻ cấu hình.
export default function Loading() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Skeleton className="h-6 w-52" />
        <Skeleton className="h-4 w-72" />
      </div>
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="border-border space-y-3 rounded-xl border p-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-2/3" />
        </div>
      ))}
    </div>
  );
}
