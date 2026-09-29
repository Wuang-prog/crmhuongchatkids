"use client";

import { Gem } from "lucide-react";
import { hangThanhVien, type HangTv } from "@/lib/hang-thanh-vien";
import { MAU_TV } from "@/lib/mau-hang-tv";
import { useDsHangTv } from "@/components/hang-tv-context";
import { cn } from "@/lib/utils";

/**
 * Nhãn HẠNG THÀNH VIÊN: "Gold · -10%" trên nền chuyển sắc theo hạng. Dưới hạng thấp nhất
 * không hiện gì. Chỉ hiện hạng + % giảm — KHÔNG hiện tổng tiền (người không được xem tiền
 * vẫn cần biết để áp giảm giá). Ngưỡng/màu theo cấu hình admin (useDsHangTv).
 */
export function HangThanhVienBadge({
  tongMua,
  className,
}: {
  tongMua: number | null | undefined;
  className?: string;
}) {
  const ds = useDsHangTv();
  const h = hangThanhVien(tongMua, ds);
  if (!h) return null;
  return <NhanHangTv h={h} className={className} />;
}

/** Nhãn cho một hạng cụ thể (dùng cả ở trang chỉnh hạng để xem trước). */
export function NhanHangTv({ h, className }: { h: HangTv; className?: string }) {
  return (
    <span
      title={`Hạng thành viên ${h.ten} — giảm ${h.giam}% khi lên đơn`}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[10px] font-bold shadow-sm ring-1 ring-inset",
        MAU_TV[h.mau].nhan,
        className,
      )}
    >
      <Gem className="size-3" aria-hidden />
      {h.ten} · -{h.giam}%
    </span>
  );
}
