import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";

/** Số dòng hiện mặc định của danh sách dài. */
export const BUOC_HIEN = 50;

/** Đọc `?n=` (số dòng đang hiện): mặc định 50, tối đa `tran`. */
export function docSoHien(v: string | undefined, tran = 1000): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, tran) : BUOC_HIEN;
}

/**
 * ẨN / HIỆN DANH SÁCH DÀI (19/10/2026 — chủ: "có thể để ẩn hiện", chọn cho Kho / Tình trạng
 * đơn). Mặc định 50 dòng cho trang nhẹ (Kho 6.000 phần tử, Tình trạng đơn 5.000 — đơ ~0,5 s);
 * bấm "Hiện thêm" / "Hiện tất cả" / "Thu gọn". Chạy bằng `?n=` nên server chỉ gửi đúng số
 * dòng cần vẽ. Không cuộn lên đầu khi bấm.
 */
export function HienThem({
  dangHien,
  tong,
  href,
  tran = 1000,
}: {
  dangHien: number;
  tong: number;
  href: (n: number) => string;
  tran?: number;
}) {
  if (tong <= BUOC_HIEN) return null;
  const het = dangHien >= tong || dangHien >= tran;
  const nut =
    "border-border bg-card hover:bg-muted inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium pointer-coarse:min-h-11";
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 py-1 text-xs">
      <span className="text-muted-foreground tabular-nums">
        Đang hiện {Math.min(dangHien, tong).toLocaleString("vi-VN")} / {tong.toLocaleString("vi-VN")}
      </span>
      {!het && (
        <>
          <Link href={href(dangHien + BUOC_HIEN)} scroll={false} className={nut}>
            <ChevronDown className="size-3.5" aria-hidden /> Hiện thêm {BUOC_HIEN}
          </Link>
          <Link href={href(Math.min(tong, tran))} scroll={false} className={nut}>
            Hiện tất cả{tong > tran ? ` (tối đa ${tran.toLocaleString("vi-VN")})` : ""}
          </Link>
        </>
      )}
      {dangHien > BUOC_HIEN && (
        <Link href={href(BUOC_HIEN)} scroll={false} className={nut}>
          <ChevronUp className="size-3.5" aria-hidden /> Thu gọn
        </Link>
      )}
    </div>
  );
}
