import Link from "next/link";
import { FileBarChart, PackageSearch, Search } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PeriodFilter } from "@/components/period-filter";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { NutInXuat } from "@/components/nut-in-xuat";
import { cn } from "@/lib/utils";
import { resolvePeriod, vnDateString } from "@/lib/format";
import { cuaHangCuaJob } from "@/lib/kho";
import { layMocKho } from "@/lib/kho-crm";
import { tongHopTonKho } from "@/lib/kho-so";
import { congXnt, locTheoTuKhoa, type TongXnt } from "@/lib/kho-so-thuan";
import { boDau } from "@/lib/ai/hoi-ai-thuan";

/** Số kiểu sổ kế toán: 0 để trống, số âm giữ dấu. */
export const soSo = (n: number) => (n ? n.toLocaleString("vi-VN") : "");
export const ngayVnTu = (d: Date) => vnDateString(d).split("-").reverse().join("/");

export type KyBaoCao = { period?: string; from?: string; to?: string };

/** Tham số kỳ để nối vào link (giữ kỳ khi bấm sang sổ chi tiết rồi quay lại). */
export function thamSoKy(sp: KyBaoCao): Record<string, string> {
  return { ...(sp.period ? { period: sp.period } : {}), ...(sp.from ? { from: sp.from } : {}), ...(sp.to ? { to: sp.to } : {}) };
}

/**
 * TỔNG HỢP TỒN KHO (10/11/2026 — chủ gửi mẫu phần mềm kế toán: đầu kỳ / nhập / xuất / cuối kỳ theo số lượng + giá trị; bấm mã
 * hàng ra sổ chi tiết của mã đó). Giá trị chỉ admin thấy (luật giá vốn 30/10/2026); kho / QL thấy cột số lượng.
 */
export async function BangXnt({ projectId, tenCuaHang, sp, q, xemTien }: { projectId: number; tenCuaHang: string; sp: KyBaoCao; q: string; xemTien: boolean }) {
  const ch = await cuaHangCuaJob(projectId);
  const moc = ch ? await layMocKho(ch.khoa) : null;
  if (!ch || !moc) {
    return <EmptyState icon={PackageSearch} title="Cửa hàng chưa có mốc tồn kho" description="Báo cáo xuất nhập tồn tính từ mốc reset kho của CRM." />;
  }
  const ky = resolvePeriod(sp.period, sp.from, sp.to);
  const tatCa = await tongHopTonKho(ch.khoa, ky.from, ky.to);
  const ds = locTheoTuKhoa(tatCa, q, boDau);
  const tong = congXnt(ds);
  const thamKy = thamSoKy(sp);
  const hrefSo = (pid: number) => `/kho/so-chi-tiet/${pid}?${new URLSearchParams(thamKy)}`;
  const nhom = xemTien ? 2 : 1;
  const excel = `/api/kho/xnt?${new URLSearchParams({ project: String(projectId), ...thamKy, ...(q ? { q } : {}) })}`;

  return (
    <section className="hc-panel hc-vung-in space-y-3 p-3">
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <PeriodFilter period={ky.key} from={sp.from} to={sp.to} giuThem={{ tab: "bao_cao", q: q || undefined }} />
        <form method="GET" className="flex items-end gap-2">
          <input type="hidden" name="tab" value="bao_cao" />
          {Object.entries(thamKy).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <Input name="q" defaultValue={q} placeholder="Tìm mã / tên hàng" className="h-9 w-56 pointer-coarse:h-11" />
          <Button type="submit" size="sm" variant="outline" className="h-9 pointer-coarse:h-11">
            <Search className="size-4" /> Tìm
          </Button>
        </form>
        <div className="ml-auto">
          <NutInXuat excel={ds.length ? excel : undefined} />
        </div>
      </div>

      <header className="text-center">
        <h2 className="font-heading text-base font-bold tracking-wide uppercase">Tổng hợp tồn kho</h2>
        <p className="text-muted-foreground text-xs italic">
          Cửa hàng: {tenCuaHang} · {ky.label} ({ngayVnTu(ky.from)} – {ngayVnTu(ky.to)})
        </p>
        <p className="text-muted-foreground mt-0.5 text-[11px] print:hidden">
          Bấm mã hàng để xem sổ chi tiết. Xuất = đơn đã đóng gói trở đi (kể cả Shopee){xemTien ? "; giá trị xuất và dòng chưa có giá tính theo giá vốn hiện dùng của mã" : ""}.
        </p>
      </header>

      {ds.length === 0 ? (
        <EmptyState icon={FileBarChart} title="Không có số liệu" description={q ? "Không mã nào khớp từ khoá trong kỳ này." : "Kỳ này chưa có tồn, nhập hay xuất nào."} />
      ) : (
        <div className="max-h-[70vh] overflow-auto rounded-md border">
          <table className="w-full min-w-[760px] border-collapse text-sm tabular-nums">
            <thead className="bg-muted sticky top-0 z-10 text-xs">
              <tr className="[&>th]:border [&>th]:px-2 [&>th]:py-1.5 [&>th]:font-semibold">
                <th rowSpan={2} className="text-left">Mã hàng</th>
                <th rowSpan={2} className="text-left">Tên hàng</th>
                <th rowSpan={2}>ĐVT</th>
                <th colSpan={nhom}>Đầu kỳ</th>
                <th colSpan={nhom}>Nhập kho</th>
                <th colSpan={nhom}>Xuất kho</th>
                <th colSpan={nhom}>Cuối kỳ</th>
              </tr>
              <tr className="[&>th]:border [&>th]:px-2 [&>th]:py-1 [&>th]:font-medium">
                {[0, 1, 2, 3].map((i) => (xemTien ? [<th key={`s${i}`}>Số lượng</th>, <th key={`g${i}`}>Giá trị</th>] : <th key={`s${i}`}>Số lượng</th>))}
              </tr>
            </thead>
            <tbody>
              {ds.map((r) => (
                <tr key={r.nhanhId} className="hover:bg-muted/50 [&>td]:border [&>td]:px-2 [&>td]:py-1.5">
                  <td className="whitespace-nowrap">
                    <Link prefetch={false} href={hrefSo(r.nhanhId)} className="text-primary font-mono text-xs font-medium hover:underline">
                      {r.ma ?? `#${r.nhanhId}`}
                    </Link>
                  </td>
                  <td>
                    <Link prefetch={false} href={hrefSo(r.nhanhId)} className="text-primary hover:underline">
                      {r.ten}
                    </Link>
                  </td>
                  <td className="text-center text-xs">{r.dvt ?? ""}</td>
                  <OSo x={r} xemTien={xemTien} />
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-muted sticky bottom-0 font-semibold">
              <tr className="[&>td]:border [&>td]:px-2 [&>td]:py-1.5">
                <td colSpan={3}>Tổng cộng ({ds.length} mã)</td>
                <OSo x={tong} xemTien={xemTien} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

function OSo({ x, xemTien }: { x: TongXnt; xemTien: boolean }) {
  const cap: [number, number][] = [
    [x.dauSl, x.dauGt],
    [x.nhapSl, x.nhapGt],
    [x.xuatSl, x.xuatGt],
    [x.cuoiSl, x.cuoiGt],
  ];
  return (
    <>
      {cap.map(([sl, gt], i) => [
        <td key={`s${i}`} className={cn("text-right", sl < 0 && "text-destructive")}>
          {soSo(sl)}
        </td>,
        xemTien ? (
          <td key={`g${i}`} className={cn("text-right", gt < 0 && "text-destructive")}>
            {soSo(gt)}
          </td>
        ) : null,
      ])}
    </>
  );
}
