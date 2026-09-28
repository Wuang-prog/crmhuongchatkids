"use client";

import { createContext, useContext, useState } from "react";
import { ChevronUp, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * CHẾ ĐỘ GỌN CỦA HỘP THƯ DƯỚI 1280px (điện thoại + iPad).
 *   · 25/09/2026 iPad — chủ khoanh thanh tìm chung + thanh lọc: "cần làm ẩn hiện, không
 *     được để cố định như bây giờ".
 *   · 28/09/2026 điện thoại — "ẩn đi, không cần hiện lên bố cục vì tốn diện tích; vào
 *     hội thoại rồi thì phần tìm kiếm không cần nữa".
 *
 * Mặc định GỌN: ẩn cả thanh trên cùng của app (tìm SĐT, chuông, tài khoản — xem
 * `topbar.tsx`, ẩn bằng `:has([data-hop-thu-gon])`) lẫn thanh tìm/lọc hộp thư. Nút
 * "Tìm & lọc" ở đầu cột danh sách bật lại cả hai. Mở hội thoại khác (`khoa` đổi) là tự
 * gọn lại — điện thoại đang trong khung chat thì không có gì chiếm đầu màn.
 * Màn ≥1280px không đổi (đủ chỗ).
 * Ẩn bằng CSS (không gỡ khỏi cây) để thanh "tự làm mới" trong thanh lọc vẫn chạy.
 */
const Ctx = createContext<{ mo: boolean; setMo: (v: boolean) => void }>({
  mo: false,
  setMo: () => {},
});

export function KhungHopThu({
  className,
  khoa,
  children,
}: {
  className?: string;
  /** Hội thoại đang mở — đổi là tự thu gọn lại. */
  khoa: string;
  children: React.ReactNode;
}) {
  const [mo, setMo] = useState(false);
  const [khoaCu, setKhoaCu] = useState(khoa);
  if (khoa !== khoaCu) {
    setKhoaCu(khoa);
    setMo(false);
  }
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
  return <div className={cn(className, !mo && "max-xl:hidden!")}>{children}</div>;
}

/** Nút bật/tắt ở đầu cột danh sách — chỉ iPad. `soLoc` = số bộ lọc đang bật. */
export function NutMoLoc({ soLoc }: { soLoc: number }) {
  const { mo, setMo } = useContext(Ctx);
  return (
    <button
      type="button"
      onClick={() => setMo(!mo)}
      aria-expanded={mo}
      className="bg-card/95 border-border/60 text-primary hover:bg-primary/5 sticky top-0 z-10 flex w-full items-center gap-1.5 border-b px-2.5 py-2 text-xs font-semibold backdrop-blur xl:hidden"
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
