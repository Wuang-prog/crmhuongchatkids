"use client";

import { createContext, useContext, useState } from "react";
import { ChevronUp, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * CHẾ ĐỘ GỌN CỦA HỘP THƯ TRÊN MÁY TÍNH BẢNG (25/09/2026 — chủ khoanh thanh tìm chung +
 * thanh lọc trên iPad: "cần làm ẩn hiện, không được để cố định như bây giờ").
 *
 * Từ 768 đến 1279px (iPad) mặc định GỌN: ẩn cả thanh trên cùng của app (tìm SĐT, chuông,
 * tài khoản — xem `topbar.tsx`, ẩn bằng `:has([data-hop-thu-gon])`) lẫn thanh tìm/lọc hộp
 * thư — khung chat được thêm ~140px. Nút "Tìm & lọc" ở đầu cột danh sách bật lại cả hai.
 * Điện thoại và màn ≥1280px không đổi: điện thoại cần thanh lọc ở màn danh sách, màn
 * rộng thì đủ chỗ.
 * Ẩn bằng CSS (không gỡ khỏi cây) để thanh "tự làm mới" trong thanh lọc vẫn chạy.
 */
const Ctx = createContext<{ mo: boolean; setMo: (v: boolean) => void }>({
  mo: false,
  setMo: () => {},
});

export function KhungHopThu({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const [mo, setMo] = useState(false);
  return (
    <Ctx.Provider value={{ mo, setMo }}>
      <div
        data-hop-thu-gon={mo ? undefined : ""}
        className={cn(className, !mo && "md:max-xl:h-[calc(100dvh-2.5rem)]!")}
      >
        {children}
      </div>
    </Ctx.Provider>
  );
}

/** Thanh tìm/lọc: iPad chỉ hiện khi đã bấm "Tìm & lọc". */
export function KhoiLoc({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const { mo } = useContext(Ctx);
  return <div className={cn(className, !mo && "md:max-xl:hidden!")}>{children}</div>;
}

/** Nút bật/tắt ở đầu cột danh sách — chỉ iPad. `soLoc` = số bộ lọc đang bật. */
export function NutMoLoc({ soLoc }: { soLoc: number }) {
  const { mo, setMo } = useContext(Ctx);
  return (
    <button
      type="button"
      onClick={() => setMo(!mo)}
      aria-expanded={mo}
      className="bg-card/95 border-border/60 text-primary hover:bg-primary/5 sticky top-0 z-10 hidden w-full items-center gap-1.5 border-b px-2.5 py-2 text-xs font-semibold backdrop-blur md:flex xl:hidden"
    >
      {mo ? (
        <ChevronUp className="size-3.5" aria-hidden />
      ) : (
        <SlidersHorizontal className="size-3.5" aria-hidden />
      )}
      {mo ? "Thu gọn thanh trên" : "Tìm & lọc"}
      {soLoc > 0 && (
        <span className="bg-primary text-primary-foreground ml-auto rounded-full px-1.5 text-[10px]">
          {soLoc} lọc
        </span>
      )}
    </button>
  );
}
