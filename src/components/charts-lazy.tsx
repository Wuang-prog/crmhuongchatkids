"use client";

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

// BIỂU ĐỒ TẢI SAU (02/10/2026 — tăng tốc): thư viện biểu đồ (recharts ~390 KB) không còn chặn
// trang hiện ra — số liệu hiện trước, biểu đồ tải ngay sau đó trong khung chờ cùng cỡ.
const cho = () => <Skeleton className="h-[260px] w-full rounded-xl" />;

const RevenueTre = dynamic(() => import("./charts").then((m) => m.MonthlyRevenueChart), { ssr: false, loading: cho });
const LeadsTre = dynamic(() => import("./charts").then((m) => m.MonthlyLeadsChart), { ssr: false, loading: cho });
const OrdersTre = dynamic(() => import("./charts").then((m) => m.MonthlyOrdersChart), { ssr: false, loading: cho });
const Daily30Tre = dynamic(() => import("./charts").then((m) => m.Daily30Chart), { ssr: false, loading: cho });

/**
 * CHỈ VẼ KHI CUỘN TỚI (19/10/2026 — chủ: "trang web chưa mượt"). recharts lúc khởi tạo vẫn đo
 * chữ vài chục lần (mỗi lần bắt trình duyệt tính lại bố cục cả trang) — Dashboard điện thoại bị
 * chặn ~0,8 s ngay lúc mở dù biểu đồ nằm dưới màn hình đầu. Vẽ khi khung sắp lọt vào màn hình
 * (cách 300px) → trang mở ra bấm được ngay; cả gói 390 KB cũng chỉ tải lúc đó.
 */
function KhiThay({ cao, children }: { cao: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [thay, setThay] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || thay) return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          setThay(true);
          io.disconnect();
        }
      },
      { rootMargin: "300px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [thay]);
  return <div ref={ref}>{thay ? children : <Skeleton className="w-full rounded-xl" style={{ height: cao }} />}</div>;
}

export function MonthlyRevenueChart(p: ComponentProps<typeof RevenueTre>) {
  return (
    <KhiThay cao={128}>
      <RevenueTre {...p} />
    </KhiThay>
  );
}
export function MonthlyLeadsChart(p: ComponentProps<typeof LeadsTre>) {
  return (
    <KhiThay cao={200}>
      <LeadsTre {...p} />
    </KhiThay>
  );
}
export function MonthlyOrdersChart(p: ComponentProps<typeof OrdersTre>) {
  return (
    <KhiThay cao={200}>
      <OrdersTre {...p} />
    </KhiThay>
  );
}
export function Daily30Chart(p: ComponentProps<typeof Daily30Tre>) {
  return (
    <KhiThay cao={200}>
      <Daily30Tre {...p} />
    </KhiThay>
  );
}
