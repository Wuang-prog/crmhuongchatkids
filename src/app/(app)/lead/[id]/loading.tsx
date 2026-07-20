import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="space-y-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-64" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        {/* Card thông tin */}
        <div className="border-border space-y-3 rounded-xl border p-4 lg:col-start-1 lg:row-start-1">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-4 w-52" />
          <Skeleton className="h-14 w-full rounded-md" />
        </div>
        {/* Panel xử lý */}
        <div className="border-border space-y-3 rounded-xl border p-4 lg:col-start-2 lg:row-start-1">
          <Skeleton className="h-12 w-full rounded-md" />
          <div className="grid grid-cols-3 gap-1.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-11 rounded-lg" />
            ))}
          </div>
          <Skeleton className="h-11 w-full rounded-md" />
        </div>
        {/* Timeline */}
        <div className="border-border space-y-4 rounded-xl border p-4 lg:col-start-1">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex gap-3">
              <Skeleton className="size-8 shrink-0 rounded-full" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-48" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
