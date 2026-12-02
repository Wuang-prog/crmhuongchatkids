"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlarmClock, ShoppingCart, StickyNote } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/**
 * NGĂN "LÊN ĐƠN / HẸN GỌI" TRÊN ĐIỆN THOẠI (02/12/2026 — chủ: "dành hết không gian để tối ưu cho việc nhắn tin với
 * khách trên mobile, phần tạo đơn tích hợp vào mục lên đơn / hẹn gọi").
 * Dưới 768px: bảng Thông tin | Tạo đơn (CustomerPanel) và thanh SALE không còn xếp dưới khung chat — khung chat chiếm
 * trọn màn (thanh tab dưới cũng ẩn khi đang mở hội thoại). Chúng nằm trong ngăn kéo từ dưới lên, mở bằng nút
 * "Lên đơn" ở đầu khung chat, mục ≡ "Lên đơn / hẹn gọi", "Thông tin khách hàng", hoặc nút ghi chú.
 * Từ 768px trở lên không đổi gì.
 */
export type MoNgan = { tab?: "thong-tin" | "tao-don"; muc?: "ho-so-khach" | "ghi-chu" };
const SU_KIEN_MO = "hop-thu:mo-ngan";
export const SU_KIEN_TAB = "hop-thu:chon-tab";

export const laDienThoai = () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;

/** Mở ngăn trên điện thoại. Trả false nếu đang ở màn lớn (nơi gọi tự cuộn tới bảng như cũ). */
export function moNganKhach(d: MoNgan): boolean {
  if (!laDienThoai()) return false;
  window.dispatchEvent(new CustomEvent<MoNgan>(SU_KIEN_MO, { detail: d }));
  return true;
}

export function NganKhachDienThoai({
  leadId,
  thanh,
  children,
}: {
  leadId: number | null;
  /** Thanh SALE (gắn thẻ tên sale / giao) — trên điện thoại chỉ hiện trong ngăn. */
  thanh?: React.ReactNode;
  /** CustomerPanel (bản dùng trong ngăn). */
  children: React.ReactNode;
}) {
  const [mo, setMo] = useState(false);
  const hop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const nghe = (e: Event) => {
      const d = (e as CustomEvent<MoNgan>).detail ?? {};
      setMo(true);
      // Chờ ngăn dựng xong rồi chọn tab / cuộn tới mục — tìm TRONG ngăn (bảng ẩn ngoài trang trùng id).
      setTimeout(() => {
        if (d.tab) window.dispatchEvent(new CustomEvent(SU_KIEN_TAB, { detail: d.tab }));
        if (d.muc) hop.current?.querySelector(`#${d.muc}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
    };
    window.addEventListener(SU_KIEN_MO, nghe);
    return () => window.removeEventListener(SU_KIEN_MO, nghe);
  }, []);

  return (
    <Sheet open={mo} onOpenChange={setMo}>
      <SheetContent side="bottom" className="h-[92dvh] gap-0 rounded-t-2xl p-0 md:hidden">
        <SheetTitle className="sr-only">Thông tin khách và lên đơn</SheetTitle>
        <div ref={hop} className="flex h-full min-h-0 flex-col">
          <div className="border-border/70 flex shrink-0 items-center gap-2 border-b px-3 py-2 pr-12">
            <span className="text-sm font-bold">Lên đơn / Hẹn gọi</span>
            {leadId && (
              <Link
                href={`/lead/${leadId}`}
                className="text-primary ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold hover:bg-primary/10"
              >
                <AlarmClock className="size-3.5" aria-hidden /> Hẹn gọi nhắc nhở
              </Link>
            )}
          </div>
          {thanh && <div className="border-border/70 shrink-0 border-b">{thanh}</div>}
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Nút đầu khung chat trên điện thoại: Lên đơn (mở ngăn ở tab Tạo đơn) + ghi chú. */
export function NutNganDienThoai({ coLead, className }: { coLead: boolean; className?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center gap-1 md:hidden", className)}>
      <button
        type="button"
        onClick={() => moNganKhach(coLead ? { tab: "tao-don" } : { tab: "thong-tin", muc: "ho-so-khach" })}
        className="bg-primary text-primary-foreground inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold"
        title="Lên đơn / hẹn gọi"
      >
        <ShoppingCart className="size-4" aria-hidden />
        Lên đơn
      </button>
      <button
        type="button"
        onClick={() => moNganKhach({ tab: "thong-tin", muc: "ghi-chu" })}
        aria-label="Ghi chú nội bộ"
        title="Ghi chú nội bộ"
        className="text-muted-foreground hover:text-foreground hover:bg-muted flex size-8 items-center justify-center rounded-md"
      >
        <StickyNote className="size-5" aria-hidden />
      </button>
    </span>
  );
}
