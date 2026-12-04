import Link from "next/link";
import { Target } from "lucide-react";
import { formatMoney } from "@/lib/format";
import { NHAN_TRANG_THAI, type BamMucTieu } from "@/lib/simi-muc-tieu-thuan";
import { cn } from "@/lib/utils";

/**
 * KHỐI BÁM MỤC TIÊU (04/12/2026, lib/simi-muc-tieu*.ts): ngày · tháng · năm + chỉ tiêu đề xuất từng bộ phận
 * + kế hoạch SIMI viết (hoặc kế hoạch mẫu của máy khi AI tắt).
 */
const MAU: Record<BamMucTieu["trangThai"], string> = {
  dat: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
  kip: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
  cham: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
  nguy: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200",
  chua_dat_muc_tieu: "bg-muted text-muted-foreground",
};

function Thanh({ pct, leRa }: { pct: number; leRa: number }) {
  return (
    <div className="bg-muted relative h-2 overflow-hidden rounded-full" title={`Đạt ${pct}% · lẽ ra ${leRa}%`}>
      <div className={cn("h-full rounded-full", pct >= leRa ? "bg-emerald-500" : pct >= leRa * 0.9 ? "bg-amber-500" : "bg-rose-500")} style={{ width: `${Math.min(100, pct)}%` }} />
      <div className="bg-foreground/70 absolute top-0 h-full w-0.5" style={{ left: `${Math.min(100, leRa)}%` }} aria-hidden />
    </div>
  );
}

export function KhoiBamMucTieu({
  b,
  loi,
  keHoach,
  tamTinh,
}: {
  b: BamMucTieu;
  loi?: string;
  keHoach: { boPhan: string; viec: string[] }[];
  /** Số tính ngay lúc mở trang (chưa có trong báo cáo sáng). */
  tamTinh?: boolean;
}) {
  const thang = `${b.thang.slice(5)}/${b.thang.slice(0, 4)}`;
  if (!b.mucTieu) {
    return (
      <section className="hc-panel space-y-1 border p-3">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold">
          <Target className="text-primary size-4" aria-hidden /> Bám mục tiêu · tháng {thang}
        </h2>
        <p className="text-muted-foreground text-sm">
          Chưa đặt mục tiêu tháng {thang}. Đặt ở khối Mục tiêu tháng trên{" "}
          <Link href="/dashboard" className="text-primary hover:underline">Dashboard</Link> để SIMI bám và lập kế hoạch cho từng bộ phận.
        </p>
      </section>
    );
  }
  return (
    <section className="hc-panel space-y-3 border p-3">
      <h2 className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
        <Target className="text-primary size-4" aria-hidden /> Bám mục tiêu · tháng {thang}
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", MAU[b.trangThai])}>{NHAN_TRANG_THAI[b.trangThai]}</span>
        {tamTinh && <span className="text-muted-foreground text-[10px] font-normal">(số tính lúc mở trang — kế hoạch SIMI viết có trong báo cáo sáng mai)</span>}
      </h2>
      {loi && <p className="leading-relaxed">{loi}</p>}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border p-2.5">
          <p className="text-muted-foreground text-xs">Hôm nay cần</p>
          <p className="text-lg font-bold tabular-nums">{formatMoney(b.canHomNay ?? 0)}</p>
          <p className="text-muted-foreground text-xs tabular-nums">
            Hôm qua {formatMoney(b.homQua)} · {b.phanTramHomQua ?? 0}% bình quân {formatMoney(b.binhQuanNgay ?? 0)}/ngày
          </p>
        </div>
        <div className="space-y-1 rounded-lg border p-2.5">
          <p className="text-muted-foreground text-xs">Tháng · còn {b.ngayConLai} ngày</p>
          <p className="text-lg font-bold tabular-nums">
            {formatMoney(b.daDat)} <span className="text-muted-foreground text-xs font-normal">/ {formatMoney(b.mucTieu)}</span>
          </p>
          <Thanh pct={b.phanTram ?? 0} leRa={b.phanTramLeRa} />
          <p className="text-muted-foreground text-xs tabular-nums">
            {b.phanTram}% · lẽ ra {b.phanTramLeRa}% · giữ nhịp {formatMoney(b.nhipThucTe)}/ngày → {formatMoney(b.duKienCuoiThang)}
            {b.thieuDuKien > 0 ? ` (thiếu ${formatMoney(b.thieuDuKien)})` : ""}
          </p>
        </div>
        <div className="space-y-1 rounded-lg border p-2.5">
          <p className="text-muted-foreground text-xs">Năm {b.nam.nam}</p>
          {b.nam.mucTieu > 0 ? (
            <>
              <p className="text-lg font-bold tabular-nums">
                {formatMoney(b.nam.daDat)} <span className="text-muted-foreground text-xs font-normal">/ {formatMoney(b.nam.mucTieu)}</span>
              </p>
              <Thanh pct={b.nam.phanTram ?? 0} leRa={b.nam.phanTramLeRa ?? 0} />
              <p className="text-muted-foreground text-xs tabular-nums">
                {b.nam.phanTram}% · lẽ ra {b.nam.phanTramLeRa}% · cộng {b.nam.soThangDat} tháng đã đặt, tính từ tháng {(b.nam.tuThang ?? "").slice(5)}
              </p>
            </>
          ) : (
            <p className="text-muted-foreground text-sm">Chưa đặt mục tiêu các tháng · đã bán {formatMoney(b.nam.daDat)}</p>
          )}
        </div>
      </div>

      {b.boPhan.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-left text-[11px]">
              <tr>
                <th className="pb-1 font-medium">Bộ phận</th>
                <th className="pb-1 text-right font-medium">Chỉ tiêu đề xuất</th>
                <th className="pb-1 text-right font-medium">Đã đạt</th>
                <th className="w-32 pb-1 pl-3 font-medium">Tiến độ</th>
                <th className="pb-1 text-right font-medium">Cần / ngày</th>
              </tr>
            </thead>
            <tbody>
              {b.boPhan.map((p) => (
                <tr key={p.nhom} className="border-border/50 border-t">
                  <td className="py-1.5 font-medium">{p.ten}</td>
                  <td className="py-1.5 text-right tabular-nums">
                    {formatMoney(p.chiTieu)} <span className="text-muted-foreground text-[11px]">{Math.round(p.tiTrong * 100)}%</span>
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{formatMoney(p.daDat)}</td>
                  <td className="py-1.5 pl-3">
                    <Thanh pct={p.phanTram} leRa={p.phanTramLeRa} />
                    <span className="text-muted-foreground text-[11px] tabular-nums">{p.phanTram}%</span>
                  </td>
                  <td className="py-1.5 text-right font-semibold tabular-nums">{p.daDat >= p.chiTieu ? "Đủ" : formatMoney(p.canMoiNgay)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-muted-foreground mt-1 text-[11px]">
            Chỉ tiêu bộ phận = mục tiêu tháng × tỉ trọng doanh thu 3 tháng trước của nhóm nguồn đó (máy đề xuất). Vạch đen = mức lẽ ra phải đạt tới hôm qua.
          </p>
        </div>
      )}

      {keHoach.length > 0 && (
        <div className="space-y-2">
          <p className="text-muted-foreground text-xs font-medium">Kế hoạch SIMI đề xuất cho từng bộ phận</p>
          <div className="grid gap-2 md:grid-cols-2">
            {keHoach.map((k) => (
              <div key={k.boPhan} className="rounded-lg border p-2.5">
                <p className="mb-1 text-sm font-semibold">{k.boPhan}</p>
                <ul className="list-disc space-y-0.5 pl-5 text-sm">
                  {k.viec.map((v, i) => (
                    <li key={i}>{v}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
