"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarRange } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/date-field";
import type { KieuKy } from "@/lib/ky-loc";

/**
 * BỘ LỌC NGÀY / THÁNG / NĂM (01/10/2026) — ghi vào URL `?ky=ngay|thang|nam&v=…`, giữ
 * nguyên các tham số khác của trang (vd `ns`, `tt`). Máy chủ đọc bằng docKy (lib/ky-loc.ts).
 */
export function KyLocForm({ kieu, giaTri }: { kieu: KieuKy; giaTri: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [k, setK] = useState<KieuKy>(kieu);
  const [v, setV] = useState(giaTri);

  function doiKieu(moi: KieuKy) {
    setK(moi);
    // Chuyển kiểu thì cắt/giữ phần giá trị hợp lý: 2026-09-15 → 2026-09 → 2026.
    const goc = v.length >= 7 ? v : `${v}-01`;
    setV(moi === "nam" ? goc.slice(0, 4) : moi === "thang" ? goc.slice(0, 7) : goc.length === 7 ? `${goc}-01` : goc.slice(0, 10));
  }
  function xem(e: React.FormEvent) {
    e.preventDefault();
    const p = new URLSearchParams(sp.toString());
    p.set("ky", k);
    p.set("v", v);
    p.delete("page");
    router.push(`${path}?${p}`);
  }

  return (
    <form onSubmit={xem} className="hc-panel flex flex-wrap items-center gap-2 p-2.5">
      <CalendarRange className="text-muted-foreground size-4" aria-hidden />
      <div role="radiogroup" aria-label="Lọc theo" className="bg-muted inline-flex rounded-lg p-0.5">
        {(
          [
            ["ngay", "Ngày"],
            ["thang", "Tháng"],
            ["nam", "Năm"],
          ] as const
        ).map(([key, nhan]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={k === key}
            onClick={() => doiKieu(key)}
            className={`rounded-md px-3 py-1 text-sm font-medium pointer-coarse:min-h-10 ${
              k === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
            }`}
          >
            {nhan}
          </button>
        ))}
      </div>
      {k === "nam" ? (
        <Input
          type="number"
          min={2024}
          max={2100}
          value={v}
          onChange={(e) => setV(e.target.value)}
          aria-label="Năm"
          className="h-9 w-28 tabular-nums pointer-coarse:h-11"
        />
      ) : k === "ngay" ? (
        // 15/10/2026 — ô ngày gõ dd/mm/yyyy (DateField): ô date gốc hiện THÁNG/NGÀY trên máy ngôn
        // ngữ tiếng Anh (thấy "10/15/2026" ở Dashboard điện thoại) — cùng lỗi đã sửa 07/10.
        <DateField value={v} onChange={setV} className="w-44" />
      ) : (
        <Input
          type="month"
          value={v}
          onChange={(e) => setV(e.target.value)}
          aria-label="Tháng"
          className="h-9 w-44 pointer-coarse:h-11"
        />
      )}
      <Button type="submit" size="sm" className="pointer-coarse:h-11" disabled={!v}>
        Xem
      </Button>
    </form>
  );
}
