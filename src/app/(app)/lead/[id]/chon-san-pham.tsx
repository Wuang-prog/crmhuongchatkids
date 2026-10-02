"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { capNhatDanhMucSanPham } from "./san-pham-actions";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type SanPhamChon = { nhanhId: number; code: string | null; name: string };

/** Bỏ dấu + thường — "Canxi Hàn" khớp "canxi han". */
export function boDauSP(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
}

/**
 * Lọc + xếp sản phẩm theo TÊN (29/09/2026 — chủ: "sửa thành tìm kiếm theo tên sản phẩm").
 * Mọi từ gõ vào phải có trong tên (hoặc mã); tên BẮT ĐẦU bằng chữ đã gõ lên trước, rồi
 * xếp theo tên A→Z tiếng Việt. Không gõ gì → cả danh mục theo tên.
 */
export function locTheoTen<T extends SanPhamChon>(ds: T[], go: string): T[] {
  const q = boDauSP(go.trim());
  const theoTen = (a: T, b: T) => a.name.localeCompare(b.name, "vi");
  if (!q) return [...ds].sort(theoTen);
  const tu = q.split(/\s+/);
  return ds
    .map((x) => ({ x, ten: boDauSP(x.name), ma: boDauSP(x.code ?? "") }))
    .filter(({ ten, ma }) => tu.every((t) => ten.includes(t) || ma.includes(t)))
    .sort((a, b) => {
      const da = a.ten.startsWith(q) ? 0 : a.ten.includes(q) ? 1 : 2;
      const db = b.ten.startsWith(q) ? 0 : b.ten.includes(q) ? 1 : 2;
      return da - db || theoTen(a.x, b.x);
    })
    .map(({ x }) => x);
}

/**
 * Ô CHỌN SẢN PHẨM GÕ TÌM ĐƯỢC — thay <select> dài 274 mã xếp theo mã. Bấm vào là gõ tên
 * (không cần dấu), ↑↓ + Enter để chọn trên máy tính; điện thoại chạm là chọn.
 */
export function ChonSanPham({
  ds,
  value,
  onChange,
  goiY = "",
}: {
  ds: SanPhamChon[];
  value: string;
  onChange: (nhanhId: string) => void;
  /** Chữ gợi ý sẵn trong ô tìm (vd tên sản phẩm khách đăng ký). */
  goiY?: string;
}) {
  const [mo, setMo] = useState(false);
  const [go, setGo] = useState("");
  const [chiSo, setChiSo] = useState(0);
  const oGo = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [dangCapNhat, batDauCapNhat] = useTransition();
  // MÃ MỚI TẠO TRÊN NHANH (02/10/2026): bấm là kéo danh mục về ngay rồi tải lại dữ liệu
  // trang — không phải chờ cron 15 phút.
  const capNhat = () =>
    batDauCapNhat(async () => {
      const kq = await capNhatDanhMucSanPham();
      if (kq.ok) toast.success(kq.thongBao);
      else toast.error(kq.thongBao);
      router.refresh();
    });
  const dangChon = ds.find((x) => String(x.nhanhId) === value);
  const kq = useMemo(() => locTheoTen(ds, go).slice(0, 80), [ds, go]);

  useEffect(() => {
    if (!mo) return;
    const t = setTimeout(() => oGo.current?.focus(), 30);
    return () => clearTimeout(t);
  }, [mo]);

  const chon = (x: SanPhamChon) => {
    onChange(String(x.nhanhId));
    setMo(false);
    setGo("");
  };

  return (
    <Popover
      open={mo}
      onOpenChange={(v: boolean) => {
        setMo(v);
        if (v) {
          setGo(dangChon ? "" : goiY);
          setChiSo(0);
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Chọn sản phẩm"
          className="border-input bg-card hover:border-foreground/20 flex h-9 w-full min-w-0 flex-1 items-center gap-2 rounded-lg border px-2 text-left text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] pointer-coarse:min-h-11"
        >
          {dangChon ? (
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium">{dangChon.name}</span>
              {dangChon.code && (
                <span className="text-muted-foreground ml-1.5 text-xs">{dangChon.code}</span>
              )}
            </span>
          ) : (
            <span className="text-muted-foreground min-w-0 flex-1 truncate">
              — bấm để tìm theo tên sản phẩm —
            </span>
          )}
          <ChevronDown className="text-muted-foreground size-4 shrink-0" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(92vw,30rem)] p-0"
        onOpenAutoFocus={(e: Event) => e.preventDefault()}
      >
        <div className="border-border flex items-center gap-2 border-b px-2.5">
          <Search className="text-muted-foreground size-4 shrink-0" aria-hidden />
          <input
            ref={oGo}
            value={go}
            onChange={(e) => {
              setGo(e.target.value);
              setChiSo(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setChiSo((i) => Math.min(i + 1, kq.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setChiSo((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (kq[chiSo]) chon(kq[chiSo]);
              }
            }}
            placeholder="Gõ tên sản phẩm (không cần dấu) — vd: canxi, d3k2, gac huou"
            className="h-10 w-full bg-transparent text-sm outline-none"
            aria-label="Tìm sản phẩm theo tên"
          />
        </div>
        <ul className="max-h-[min(55vh,22rem)] overflow-y-auto py-1" role="listbox">
          {kq.length === 0 ? (
            <li className="text-muted-foreground px-3 py-3 text-sm">
              Không có sản phẩm nào tên “{go.trim()}”.
            </li>
          ) : (
            kq.map((x, i) => {
              const daChon = String(x.nhanhId) === value;
              return (
                <li key={x.nhanhId} role="option" aria-selected={daChon}>
                  <button
                    type="button"
                    onMouseEnter={() => setChiSo(i)}
                    onClick={() => chon(x)}
                    className={cn(
                      "flex w-full items-center gap-2 px-3 py-2 text-left text-sm pointer-coarse:py-2.5",
                      i === chiSo && "bg-muted",
                    )}
                  >
                    <Check
                      className={cn("size-4 shrink-0", daChon ? "text-primary" : "invisible")}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{x.name}</span>
                      <span className="text-muted-foreground block text-[11px]">
                        {x.code ?? "(chưa có mã — đừng chọn)"}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
        <div className="border-border flex items-center justify-between gap-2 border-t px-3 py-1.5">
          <span className="text-muted-foreground text-[11px]">Không thấy mã mới tạo trên Nhanh?</span>
          <button
            type="button"
            onClick={capNhat}
            disabled={dangCapNhat}
            className="text-primary inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium hover:bg-primary/10 disabled:opacity-60 pointer-coarse:min-h-9"
          >
            <RefreshCw className={cn("size-3.5", dangCapNhat && "animate-spin")} aria-hidden />
            {dangCapNhat ? "Đang cập nhật…" : "Cập nhật mã mới"}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
