import { Skeleton } from "@/components/ui/skeleton";

/**
 * Hộp thư nạp chậm nhất trong các trang sale dùng (kéo hội thoại + tin nhắn + ghi chú).
 * Trước đây không có khung chờ nên bấm vào là màn đứng im vài giây, sale tưởng treo.
 */
export default function Loading() {
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-4 w-48" />
      </div>
      <div className="flex flex-col gap-3 md:h-[calc(100dvh-11rem)] md:flex-row">
        {/* Danh sách hội thoại */}
        <div className="border-border w-full shrink-0 space-y-2 rounded-lg border p-2.5 md:w-72">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-11 w-full rounded-md" />
          ))}
        </div>
        {/* Khung tin nhắn — chỉ hiện từ md (điện thoại xem danh sách trước) */}
        <div className="border-border hidden flex-1 flex-col gap-2 rounded-lg border p-3 md:flex">
          <Skeleton className="h-5 w-40" />
          <div className="mt-2 flex flex-col gap-2">
            <Skeleton className="h-9 w-1/2 self-start rounded-lg" />
            <Skeleton className="h-9 w-2/5 self-end rounded-lg" />
            <Skeleton className="h-14 w-3/5 self-start rounded-lg" />
            <Skeleton className="h-9 w-1/3 self-end rounded-lg" />
          </div>
        </div>
        {/* Thông tin khách */}
        <div className="border-border hidden w-64 shrink-0 space-y-3 rounded-lg border p-3 md:block">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-16 w-full rounded-md" />
        </div>
      </div>
    </div>
  );
}
