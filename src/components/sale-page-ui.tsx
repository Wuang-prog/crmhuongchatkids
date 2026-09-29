import type { LucideIcon } from "lucide-react";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

/** "12,5%" / "—" (null = không có mẫu số — không bịa 0%). */
export function pct(v: number | null | undefined): string {
  return v == null ? "—" : `${v.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
}

export function TheSo({
  nhan,
  giaTri,
  phu,
  Icon,
  mau = "text-foreground",
}: {
  nhan: string;
  giaTri: string;
  phu?: React.ReactNode;
  Icon: LucideIcon;
  mau?: string;
}) {
  return (
    <div className="hc-panel flex flex-col gap-1 p-3">
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
        <Icon className="size-4" aria-hidden /> {nhan}
      </span>
      <span className={cn("font-heading text-2xl font-bold tracking-tight tabular-nums", mau)}>{giaTri}</span>
      {phu && <span className="text-muted-foreground text-xs">{phu}</span>}
    </div>
  );
}

/** Thanh tiến độ % đạt mục tiêu — xanh ≥100, vàng ≥70, đỏ dưới. */
export function ThanhDat({ dat, className }: { dat: number | null; className?: string }) {
  if (dat == null) return null;
  const mau = dat >= 100 ? "bg-emerald-500" : dat >= 70 ? "bg-amber-500" : "bg-rose-500";
  return (
    <div className={cn("bg-muted h-2 w-full overflow-hidden rounded-full", className)} role="progressbar" aria-valuenow={Math.round(dat)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full", mau)} style={{ width: `${Math.min(100, dat)}%` }} />
    </div>
  );
}

export function BangSanPham({ ds, tieuDe }: { ds: { ten: string; soLuong: number; tien: number }[]; tieuDe: string }) {
  const tongSl = ds.reduce((t, x) => t + x.soLuong, 0);
  const tongTien = ds.reduce((t, x) => t + x.tien, 0);
  return (
    <section className="hc-panel overflow-hidden">
      <h2 className="font-heading border-b px-3 py-2 text-sm">{tieuDe}</h2>
      {ds.length === 0 ? (
        <p className="text-muted-foreground px-3 py-4 text-sm">Chưa có đơn thành công trong kỳ.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground border-b text-left text-xs">
              <tr>
                <th className="px-3 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">Sản phẩm</th>
                <th className="px-3 py-2 text-right font-medium">Số lượng</th>
                <th className="px-3 py-2 text-right font-medium">Tổng tiền</th>
              </tr>
            </thead>
            <tbody>
              {ds.map((x, i) => (
                <tr key={x.ten} className="border-border/60 border-b last:border-0">
                  <td className="text-muted-foreground px-3 py-1.5 tabular-nums">{i + 1}</td>
                  <td className="px-3 py-1.5">{x.ten}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{x.soLuong.toLocaleString("vi-VN")}</td>
                  <td className="px-3 py-1.5 text-right font-medium tabular-nums">{formatMoney(x.tien)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-muted/40 font-semibold">
              <tr>
                <td className="px-3 py-2" colSpan={2}>
                  Tổng
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{tongSl.toLocaleString("vi-VN")}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatMoney(tongTien)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
