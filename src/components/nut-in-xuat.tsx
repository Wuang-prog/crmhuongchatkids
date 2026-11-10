"use client";

import { FileSpreadsheet, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Nút In + Xuất Excel cho báo cáo dạng sổ (10/11/2026 — báo cáo kho theo mẫu phần mềm kế toán).
 * In: chỉ vùng có lớp `hc-vung-in` (xem khối @media print ở globals.css) — thanh bên, thanh trên, bộ lọc đều ẩn.
 */
export function NutInXuat({ excel }: { excel?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <Button type="button" size="sm" variant="outline" className="h-9 pointer-coarse:h-11" onClick={() => window.print()}>
        <Printer className="size-4" /> In
      </Button>
      {excel && (
        <Button asChild size="sm" variant="outline" className="h-9 pointer-coarse:h-11">
          <a href={excel} download>
            <FileSpreadsheet className="size-4" /> Xuất Excel
          </a>
        </Button>
      )}
    </div>
  );
}
