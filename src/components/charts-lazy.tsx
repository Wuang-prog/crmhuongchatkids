"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

// BIỂU ĐỒ TẢI SAU (02/10/2026 — tăng tốc): thư viện biểu đồ (recharts ~390 KB) không còn chặn
// trang hiện ra — số liệu hiện trước, biểu đồ tải ngay sau đó trong khung chờ cùng cỡ.
const cho = () => <Skeleton className="h-[260px] w-full rounded-xl" />;

export const MonthlyRevenueChart = dynamic(() => import("./charts").then((m) => m.MonthlyRevenueChart), {
  ssr: false,
  loading: cho,
});
export const MonthlyLeadsChart = dynamic(() => import("./charts").then((m) => m.MonthlyLeadsChart), {
  ssr: false,
  loading: cho,
});
export const MonthlyOrdersChart = dynamic(() => import("./charts").then((m) => m.MonthlyOrdersChart), {
  ssr: false,
  loading: cho,
});
export const Daily30Chart = dynamic(() => import("./charts").then((m) => m.Daily30Chart), {
  ssr: false,
  loading: cho,
});
