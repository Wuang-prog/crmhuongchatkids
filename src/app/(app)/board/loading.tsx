import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="-mx-3 overflow-x-auto px-3 pb-2 md:-mx-6 md:px-6">
      <div className="flex min-h-[60dvh] min-w-full gap-3">
        {Array.from({ length: 7 }).map((_, i) => (
          <div
            key={i}
            className="bg-muted/40 border-border flex min-w-[160px] flex-1 flex-col rounded-lg border"
          >
            <div className="flex items-center gap-1.5 border-b px-2.5 pt-2.5 pb-2">
              <Skeleton className="size-4 rounded" />
              <Skeleton className="h-4 w-20" />
            </div>
            <div className="space-y-2 p-2">
              {Array.from({ length: 2 + ((i * 2) % 3) }).map((_, j) => (
                <Skeleton key={j} className="h-[68px] w-full rounded-md" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
