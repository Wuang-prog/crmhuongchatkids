import { AlertTriangle, CircleCheck, Flag } from "lucide-react";
import { formatMoney, formatMoneyCompact } from "@/lib/format";
import { NHAN_MUC, tienDo } from "@/lib/ke-hoach-thang-thuan";
import type { TienDoKeHoach } from "@/lib/ke-hoach-thang";
import { cn } from "@/lib/utils";

function Thanh({ ten, daCo, mucTieu, soNgay, ngayThang, tien = true }: { ten: string; daCo: number; mucTieu: number; soNgay: number; ngayThang: number; tien?: boolean }) {
  const t = tienDo(daCo, mucTieu, soNgay, ngayThang);
  if (!t) return null;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span>{ten}</span>
        <span className="tabular-nums">
          <b>{tien ? formatMoneyCompact(daCo) : daCo.toLocaleString("vi-VN")}</b>
          <span className="text-muted-foreground"> / {tien ? formatMoneyCompact(mucTieu) : mucTieu.toLocaleString("vi-VN")}</span>
          <span className={cn("ml-1.5 text-xs font-semibold", t.cham ? "text-rose-600" : "text-emerald-600")}>{t.tyLe}%</span>
        </span>
      </div>
      <div className="bg-muted relative h-2 overflow-hidden rounded-full">
        <div className={cn("h-full rounded-full", t.cham ? "bg-rose-500" : "bg-emerald-500")} style={{ width: `${Math.min(100, t.tyLe)}%` }} />
        <div className="bg-foreground/60 absolute top-0 h-full w-0.5" style={{ left: `${Math.min(100, t.kyVong)}%` }} title={`Kỳ vọng theo số ngày: ${t.kyVong}%`} />
      </div>
    </div>
  );
}

/** TIẾN ĐỘ KẾ HOẠCH THÁNG ĐANG CHẠY (28/10/2026): đạt bao nhiêu so với kế hoạch đã áp dụng, cảnh báo khi chậm. */
export function TienDoKeHoachKhoi({ t }: { t: TienDoKeHoach }) {
  const d = t.keHoach.duLieu;
  const tong = t.daCo.doanhThuCrm + t.daCo.doanhThuSan;
  const td = tienDo(tong, d.tong, t.soNgay, t.ngayThang);
  const canNgay = Math.max(0, Math.round((d.tong - tong) / Math.max(1, t.ngayThang - t.soNgay)));
  const kpi: [string, number | null, number, boolean][] = [
    ["Tỷ lệ huỷ / hoàn", t.daCo.tyLeHuy, d.kpi.tyLeHuyToiDa, false],
    ["Tỷ lệ làm việc chăm sóc", t.daCo.tyLeCham, d.kpi.tyLeChamToiThieu, true],
    ["Tỷ lệ khách quay lại", t.daCo.tyLeQuayLai, d.kpi.tyLeQuayLaiToiThieu, true],
  ];
  return (
    <section className={cn("hc-panel space-y-3 p-3", td?.cham && "border-rose-300 dark:border-rose-800")}>
      <h2 className="font-heading flex flex-wrap items-center gap-1.5 text-sm font-semibold">
        <Flag className="text-primary size-4" aria-hidden /> Tiến độ kế hoạch tháng này
        <span className="text-muted-foreground text-xs font-normal">
          · mức {NHAN_MUC[t.keHoach.muc]} · ngày {t.soNgay}/{t.ngayThang}
        </span>
      </h2>
      {td && (
        <p className={cn("flex items-start gap-1.5 text-sm", td.cham ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300")}>
          {td.cham ? <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />}
          {td.cham
            ? `Đang CHẬM: đạt ${td.tyLe}% mục tiêu trong khi đã qua ${td.kyVong}% số ngày. Từ nay cần ~${formatMoneyCompact(canNgay)}/ngày để kịp.`
            : `Đúng tiến độ: đạt ${td.tyLe}% mục tiêu, đã qua ${td.kyVong}% số ngày. Giữ ~${formatMoneyCompact(canNgay)}/ngày để về đích.`}
        </p>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-2.5">
          <Thanh ten="Tổng doanh thu" daCo={tong} mucTieu={d.tong} soNgay={t.soNgay} ngayThang={t.ngayThang} />
          <Thanh ten="Doanh thu đơn CRM / Nhanh" daCo={t.daCo.doanhThuCrm} mucTieu={d.doanhThuCrm} soNgay={t.soNgay} ngayThang={t.ngayThang} />
          {d.doanhThuSan > 0 && <Thanh ten="Doanh thu Shopee" daCo={t.daCo.doanhThuSan} mucTieu={d.doanhThuSan} soNgay={t.soNgay} ngayThang={t.ngayThang} />}
          {d.soDon ? <Thanh ten="Số đơn CRM / Nhanh" daCo={t.daCo.soDon} mucTieu={d.soDon} soNgay={t.soNgay} ngayThang={t.ngayThang} tien={false} /> : null}
        </div>
        <div className="space-y-3">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-xs">
              <tr className="border-b text-right">
                <th className="py-1 pr-2 text-left font-medium">Tuần</th>
                <th className="py-1 pr-2 font-medium">Mục tiêu</th>
                <th className="py-1 font-medium">Đạt</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {t.tuan.map((w) => (
                <tr key={w.nhan} className={cn("border-b last:border-0 text-right", w.dangChay && "bg-primary/5")}>
                  <td className="py-1 pr-2 text-left">
                    {w.nhan}
                    {w.dangChay && <span className="text-primary ml-1 text-[11px]">đang chạy</span>}
                  </td>
                  <td className="py-1 pr-2">{formatMoney(w.mucTieu)}</td>
                  <td className={cn("py-1 font-semibold", !w.dangChay && w.daCo > 0 && (w.daCo >= w.mucTieu ? "text-emerald-600" : "text-rose-600"))}>
                    {w.daCo > 0 ? `${formatMoneyCompact(w.daCo)} (${Math.round((w.daCo / Math.max(1, w.mucTieu)) * 100)}%)` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="space-y-1 text-sm">
            {kpi.map(([ten, nay, muc, caoLaTot]) => {
              const dat = nay == null ? null : caoLaTot ? nay >= muc : nay <= muc;
              return (
                <li key={ten} className="flex justify-between gap-2">
                  <span>{ten}</span>
                  <span className={cn("tabular-nums font-semibold", dat == null ? "text-muted-foreground" : dat ? "text-emerald-600" : "text-rose-600")}>
                    {nay == null ? "—" : `${nay}%`} <span className="text-muted-foreground text-xs font-normal">({caoLaTot ? "≥" : "≤"} {muc}%)</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
