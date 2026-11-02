import { CalendarDays, TrendingUp, Wallet } from "lucide-react";
import { formatMoney } from "@/lib/format";
import { StatTile } from "@/components/stat-tile";
import { luongTheoNgay, type NhanSuLuong } from "@/lib/luong";

/** Bảng chi phí lương theo ngày của một tháng — xem lib/luong.ts luongTheoNgay. */
export async function LuongTheoNgay({
  ds,
  thang,
  nhap,
  homNay,
}: {
  ds: NhanSuLuong[];
  thang: string;
  nhap: Map<number, Record<string, unknown>>;
  homNay: string;
}) {
  const ngay = await luongTheoNgay(ds, thang, nhap, homNay);
  const [y, m] = thang.split("-").map(Number);
  const soNgayThang = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const tong = ngay.reduce((s, x) => s + x.tong, 0);
  const binhQuan = ngay.length ? tong / ngay.length : 0;
  const cao = ngay.reduce<(typeof ngay)[number] | null>((a, x) => (!a || x.tong > a.tong ? x : a), null);
  const coDinhNgay = ds.reduce((s, n) => s + n.congThuc.reduce((t, c) => t + (c.loai === "co_dinh" ? c.tien : 0), 0), 0) / soNgayThang;
  const tongNguoi = new Map(ds.map((n) => [n.id, ngay.reduce((s, x) => s + (x.theoNguoi[n.id] ?? 0), 0)]));
  const ddmm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
  const thu = (d: string) => ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][new Date(`${d}T12:00:00Z`).getUTCDay()];

  if (ngay.length === 0) return <p className="hc-panel text-muted-foreground p-6 text-center text-sm">Tháng này chưa tới.</p>;

  return (
    <div className="space-y-3">
      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Wallet} tone="primary" accent label={`Lương ${ngay.length} ngày đầu tháng`} value={formatMoney(tong)} sub={`từ 01 tới ${ddmm(ngay[ngay.length - 1].ngay)}`} />
        <StatTile icon={CalendarDays} label="Bình quân mỗi ngày" value={formatMoney(Math.round(binhQuan))} sub={`× ${soNgayThang} ngày ≈ ${formatMoney(Math.round(binhQuan * soNgayThang))} / tháng`} />
        <StatTile icon={Wallet} tone="green" label="Phần lương cứng / ngày" value={formatMoney(Math.round(coDinhNgay))} sub={`lương cứng cả đội ÷ ${soNgayThang} ngày`} />
        <StatTile icon={TrendingUp} tone="amber" label="Ngày cao nhất" value={cao ? formatMoney(cao.tong) : "—"} sub={cao ? `${thu(cao.ngay)} ${ddmm(cao.ngay)}` : ""} />
      </div>

      <section className="hc-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="text-muted-foreground text-xs">
              <tr className="border-b">
                <th className="bg-card sticky left-0 px-3 py-2 text-left font-medium">Ngày</th>
                <th className="px-3 py-2 text-right font-semibold">Tổng lương ngày</th>
                {ds.map((n) => (
                  <th key={n.id} className="px-3 py-2 text-right font-medium whitespace-nowrap" title={n.viTri}>
                    {n.ten}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ngay.map((x) => (
                <tr key={x.ngay} className="hover:bg-muted/40 border-b last:border-0">
                  <td className="bg-card sticky left-0 px-3 py-1.5 whitespace-nowrap">
                    <span className="text-muted-foreground mr-1 text-xs">{thu(x.ngay)}</span>
                    {ddmm(x.ngay)}
                  </td>
                  <td className="px-3 py-1.5 text-right font-semibold whitespace-nowrap">{formatMoney(x.tong)}</td>
                  {ds.map((n) => (
                    <td key={n.id} className="px-3 py-1.5 text-right whitespace-nowrap">
                      {x.theoNguoi[n.id] ? formatMoney(x.theoNguoi[n.id]) : "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-muted/50 border-t font-semibold">
                <td className="bg-muted sticky left-0 px-3 py-2">Cộng</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">{formatMoney(tong)}</td>
                {ds.map((n) => (
                  <td key={n.id} className="px-3 py-2 text-right whitespace-nowrap">
                    {formatMoney(tongNguoi.get(n.id) ?? 0)}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="text-muted-foreground border-t px-3 py-2 text-xs">
          Mỗi ngày = lương cứng ÷ {soNgayThang} ngày + phần theo doanh thu / đơn đóng gói / ads… tính trên số của chính ngày đó. Số nhập tay cả tháng (số bài, chi phí,
          thưởng / trừ khác, số sửa đè) chia đều cho {soNgayThang} ngày. Cộng các ngày gần bằng bảng tháng (lệch nhỏ do làm tròn, và phần % lợi nhuận / sàn không âm từng ngày).
        </p>
      </section>
    </div>
  );
}
