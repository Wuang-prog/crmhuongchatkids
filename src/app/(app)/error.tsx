"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * MÀN BÁO LỖI cho mọi trang trong (app).
 *
 * Trước đây dự án KHÔNG có error boundary nào: server component ném lỗi (DB nghẽn, Nhanh
 * sập, truy vấn hỏng) là nhân viên thấy màn "Application error" trắng trơn của Next —
 * không biết chuyện gì, không có đường quay lại, gọi điện hỏi quản trị. Màn này giữ nguyên
 * thanh điều hướng (nằm trong layout (app)), nói bằng tiếng Việt việc cần làm, và cho bấm
 * "Thử lại" — phần lớn sự cố là chập chờn tạm thời nên tải lại là xong.
 *
 * `digest` là mã Next gắn cho lỗi ở bản chạy thật (không lộ chi tiết nội bộ ra ngoài) —
 * nhân viên đọc mã này cho quản trị là tra được đúng lỗi trong log.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Ghi ra console trình duyệt để lúc ngồi cạnh máy nhân viên còn soi được.
    console.error("Lỗi trang:", error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-10 text-center">
      <div className="bg-accent-warm/15 text-accent-warm mb-4 rounded-full p-3">
        <TriangleAlert className="size-7" aria-hidden />
      </div>
      <h1 className="mb-1.5 text-base font-semibold">Trang này đang gặp lỗi</h1>
      <p className="text-muted-foreground mb-5 text-sm">
        Thường là do mạng hoặc máy chủ chập chờn trong chốc lát. Bấm “Thử lại” trước — nếu
        vẫn lỗi thì báo quản trị kèm mã bên dưới.
      </p>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button onClick={reset} className="pointer-coarse:h-11">
          <RefreshCw aria-hidden />
          Thử lại
        </Button>
        <Button asChild variant="outline" className="pointer-coarse:h-11">
          <Link href="/">Về trang chính</Link>
        </Button>
      </div>

      {error.digest && (
        <p className="text-muted-foreground mt-5 text-[11px]">
          Mã lỗi để báo quản trị:{" "}
          <span className="font-mono select-all">{error.digest}</span>
        </p>
      )}
    </div>
  );
}
