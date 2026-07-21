"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Tự làm mới dữ liệu server-component mỗi `seconds` giây (router.refresh — nhẹ,
 * không reload cả trang). Tạm dừng khi tab ẩn để đỡ tốn query. Dùng cho các khối
 * cần cập nhật gần realtime (vd Đội ngũ trên dashboard).
 */
export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}
