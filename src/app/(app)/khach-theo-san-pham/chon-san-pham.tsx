"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { khopSanPham } from "@/lib/khach-theo-sp-thuan";
import { cn } from "@/lib/utils";

type Sp = { nhanhId: number; ten: string; ma: string | null };

/**
 * CHỌN SẢN PHẨM cho trang Khách theo sản phẩm (30/10/2026): chip đã chọn (bấm × bỏ) + nút thêm (gõ tên / mã
 * không dấu). `khoa` = tham số URL ("sp" = đã mua, "tru" = chưa mua). Đổi xong đi URL mới — máy chủ tính lại.
 */
export function ChonSanPham({
  khoa,
  nhan,
  chon,
  danhMuc,
  hrefVoi,
  tone = "primary",
}: {
  khoa: "sp" | "tru";
  nhan: string;
  chon: number[];
  danhMuc: Sp[];
  /** Tạo URL khi danh sách mã của `khoa` đổi. */
  hrefVoi: Record<string, string>;
  tone?: "primary" | "muted";
}) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [q, setQ] = useState("");
  const theoId = useMemo(() => new Map(danhMuc.map((s) => [s.nhanhId, s])), [danhMuc]);
  const goiY = useMemo(
    () => (q.trim() ? danhMuc.filter((s) => !chon.includes(s.nhanhId) && khopSanPham(s, q)).slice(0, 30) : []),
    [danhMuc, chon, q],
  );

  function di(ids: number[]) {
    const p = new URLSearchParams(hrefVoi);
    if (ids.length) p.set(khoa, ids.join(","));
    else p.delete(khoa);
    p.delete("n");
    router.push(`/khach-theo-san-pham?${p}`);
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <span className="text-muted-foreground w-full text-xs font-medium sm:w-auto">{nhan}</span>
      {chon.map((id) => {
        const s = theoId.get(id);
        return (
          <span
            key={id}
            className={cn(
              "inline-flex max-w-full items-center gap-1 rounded-full py-1 pr-1 pl-2.5 text-xs font-medium",
              tone === "primary" ? "bg-primary/10 text-primary" : "bg-muted text-foreground",
            )}
          >
            <span className="truncate">{s ? s.ten : `Mã ${id}`}</span>
            {s?.ma && <span className="font-mono text-[10px] opacity-70">{s.ma}</span>}
            <button
              type="button"
              aria-label={`Bỏ ${s?.ten ?? id}`}
              onClick={() => di(chon.filter((x) => x !== id))}
              className="hover:bg-foreground/10 rounded-full p-0.5 pointer-coarse:p-1.5"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        );
      })}
      <Popover
        open={mo}
        onOpenChange={(v: boolean) => {
          setMo(v);
          if (!v) setQ("");
        }}
      >
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="h-7 rounded-full px-2.5 text-xs pointer-coarse:h-9">
            <Plus className="size-3.5" aria-hidden /> {chon.length ? "Thêm" : "Chọn sản phẩm"}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[min(22rem,calc(100vw-2rem))] p-2">
          <Input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Gõ tên hoặc mã sản phẩm…"
            aria-label="Tìm sản phẩm"
            className="h-9 max-md:text-base"
          />
          <ul className="mt-1.5 max-h-72 overflow-y-auto">
            {q.trim() && goiY.length === 0 && <li className="text-muted-foreground p-2 text-sm">Không thấy sản phẩm.</li>}
            {goiY.map((s) => (
              <li key={s.nhanhId}>
                <button
                  type="button"
                  onClick={() => {
                    setMo(false);
                    di([...chon, s.nhanhId]);
                  }}
                  className="hover:bg-muted w-full rounded-md px-2 py-1.5 text-left text-sm pointer-coarse:py-2.5"
                >
                  {s.ten}
                  {s.ma && <span className="text-muted-foreground ml-1.5 font-mono text-[11px]">{s.ma}</span>}
                </button>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  );
}
