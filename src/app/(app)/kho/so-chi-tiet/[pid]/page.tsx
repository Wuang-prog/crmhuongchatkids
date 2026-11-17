import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BookOpenText } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { resolvePeriod, vnDateString } from "@/lib/format";
import { cuaHangCuaJob } from "@/lib/kho";
import { layMocKho } from "@/lib/kho-crm";
import { soChiTietMa } from "@/lib/kho-so";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { PeriodFilter } from "@/components/period-filter";
import { NutInXuat } from "@/components/nut-in-xuat";
import { cn } from "@/lib/utils";
import { ngayVnTu, soSo, thamSoKy } from "../../bao-cao-xnt";

export const metadata = { title: "Sổ chi tiết hàng hoá · Hương Chất Kids - CRM" };

const ngayCua = (iso: string) => vnDateString(new Date(iso)).split("-").reverse().join("/");

/**
 * SỔ CHI TIẾT VẬT TƯ HÀNG HOÁ (10/11/2026 — chủ: "trong XNT kho, bấm vào mã SP sẽ hiện ra sổ chi tiết của mã hàng hoá đó").
 * Số dư đầu kỳ → từng chứng từ nhập / xuất trong kỳ với tồn chạy → cộng phát sinh → số dư cuối kỳ. Giá trị chỉ admin.
 */
export default async function SoChiTietPage({
  params,
  searchParams,
}: {
  params: Promise<{ pid: string }>;
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "kho"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const pid = Number((await params).pid);
  if (!Number.isInteger(pid) || pid <= 0) notFound();
  const sp = await searchParams;
  const ch = await cuaHangCuaJob(project.id);
  const moc = ch ? await layMocKho(ch.khoa) : null;
  const ky = resolvePeriod(sp.period, sp.from, sp.to);
  const quayLai = `/kho?${new URLSearchParams({ tab: "bao_cao", ...thamSoKy(sp) })}`;
  if (!ch || !moc) {
    return <EmptyState icon={BookOpenText} title="Cửa hàng chưa có mốc tồn kho" description="Sổ chi tiết tính từ mốc reset kho của CRM." />;
  }
  const { sp: hang, so } = await soChiTietMa(ch.khoa, pid, ky.from, ky.to);
  if (!hang && so.dong.length === 0 && so.dau.sl === 0) notFound();
  const xemTien = user.role === "admin";
  // Đơn hàng mở được ở Tình trạng đơn — chỉ admin / QL (vai trò kho không vào trang đó).
  const moDon = user.role === "admin" || user.role === "ql";

  return (
    <div className="space-y-3">
      <Link prefetch={false} href={quayLai} className="print:hidden text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" /> Tổng hợp tồn kho
      </Link>
      <PageHeader icon={BookOpenText} title="Sổ chi tiết vật tư hàng hoá" description={`${project.name} · ${hang?.ma ?? `#${pid}`} · ${hang?.ten ?? ""}`} />

      <section className="hc-panel hc-vung-in space-y-3 p-3">
        <div className="flex flex-wrap items-end gap-3 print:hidden">
          <PeriodFilter period={ky.key} from={sp.from} to={sp.to} />
          <div className="ml-auto">
            <NutInXuat excel={`/api/kho/xnt?${new URLSearchParams({ project: String(project.id), pid: String(pid), ...thamSoKy(sp) })}`} />
          </div>
        </div>
        <header className="text-center">
          <h2 className="font-heading text-base font-bold tracking-wide uppercase">Sổ chi tiết vật tư hàng hoá</h2>
          <p className="text-sm">
            Mã hàng: <b className="font-mono">{hang?.ma ?? `#${pid}`}</b> · Tên hàng: <b>{hang?.ten ?? "Không còn trong danh mục"}</b>
            {hang?.dvt ? ` · ĐVT: ${hang.dvt}` : ""}
          </p>
          <p className="text-muted-foreground text-xs italic">
            {ky.label}: từ ngày {ngayVnTu(ky.from)} đến ngày {ngayVnTu(ky.to)}
            {xemTien && hang ? ` · giá vốn đang dùng ${soSo(hang.giaVon) || "0"}` : ""}
          </p>
        </header>

        <div className="max-h-[70vh] overflow-auto rounded-md border">
          <table className="w-full min-w-[760px] border-collapse text-sm tabular-nums">
            <thead className="bg-muted sticky top-0 z-10 text-xs">
              <tr className="[&>th]:border [&>th]:px-2 [&>th]:py-1.5 [&>th]:font-semibold">
                <th rowSpan={2}>Ngày</th>
                <th rowSpan={2} className="text-left">Số chứng từ</th>
                <th rowSpan={2} className="text-left">Diễn giải</th>
                {xemTien && <th rowSpan={2}>Đơn giá</th>}
                <th colSpan={xemTien ? 2 : 1}>Nhập</th>
                <th colSpan={xemTien ? 2 : 1}>Xuất</th>
                <th colSpan={xemTien ? 2 : 1}>Tồn</th>
              </tr>
              <tr className="[&>th]:border [&>th]:px-2 [&>th]:py-1 [&>th]:font-medium">
                {[0, 1, 2].map((i) => (xemTien ? [<th key={`s${i}`}>Số lượng</th>, <th key={`g${i}`}>Giá trị</th>] : <th key={`s${i}`}>Số lượng</th>))}
              </tr>
            </thead>
            <tbody>
              <tr className="bg-muted/40 font-semibold [&>td]:border [&>td]:px-2 [&>td]:py-1.5">
                <td colSpan={xemTien ? 4 : 3}>Số dư đầu kỳ</td>
                <td />
                {xemTien && <td />}
                <td />
                {xemTien && <td />}
                <td className={cn("text-right", so.dau.sl < 0 && "text-destructive")}>{soSo(so.dau.sl) || "0"}</td>
                {xemTien && <td className={cn("text-right", so.dau.gt < 0 && "text-destructive")}>{soSo(so.dau.gt)}</td>}
              </tr>
              {so.dong.map((d, i) => (
                <tr key={i} className="hover:bg-muted/50 [&>td]:border [&>td]:px-2 [&>td]:py-1.5">
                  <td className="text-center whitespace-nowrap">{ngayCua(d.luc)}</td>
                  <td className="whitespace-nowrap">
                    {d.phieuId ? (
                      <Link href={`/kho/phieu-nhap/${d.phieuId}`} className="text-primary font-mono text-xs hover:underline">
                        {d.chungTu}
                      </Link>
                    ) : d.donId && moDon ? (
                      <Link prefetch={false} href={`/tinh-trang-don/${d.donId}`} className="text-primary font-mono text-xs hover:underline">
                        {d.chungTu}
                      </Link>
                    ) : (
                      <span className="font-mono text-xs">{d.chungTu}</span>
                    )}
                  </td>
                  <td className="text-muted-foreground max-w-[320px] text-xs">{d.dienGiai}</td>
                  {xemTien && <td className="text-right">{soSo(d.donGia)}</td>}
                  <td className="text-right text-emerald-700 dark:text-emerald-300">{soSo(d.nhapSl)}</td>
                  {xemTien && <td className="text-right">{soSo(d.nhapGt)}</td>}
                  <td className="text-right">{soSo(d.xuatSl)}</td>
                  {xemTien && <td className="text-right">{soSo(d.xuatGt)}</td>}
                  <td className={cn("text-right font-medium", d.tonSl < 0 && "text-destructive")}>{soSo(d.tonSl) || "0"}</td>
                  {xemTien && <td className={cn("text-right", d.tonGt < 0 && "text-destructive")}>{soSo(d.tonGt)}</td>}
                </tr>
              ))}
              {so.dong.length === 0 && (
                <tr>
                  <td colSpan={xemTien ? 10 : 6} className="text-muted-foreground border px-2 py-4 text-center">
                    Không có nhập / xuất trong kỳ.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot className="bg-muted sticky bottom-0 font-semibold">
              <tr className="[&>td]:border [&>td]:px-2 [&>td]:py-1.5">
                <td colSpan={xemTien ? 4 : 3}>Cộng phát sinh ({so.dong.length} chứng từ)</td>
                <td className="text-right">{soSo(so.cuoi.nhapSl) || "0"}</td>
                {xemTien && <td className="text-right">{soSo(so.cuoi.nhapGt)}</td>}
                <td className="text-right">{soSo(so.cuoi.xuatSl) || "0"}</td>
                {xemTien && <td className="text-right">{soSo(so.cuoi.xuatGt)}</td>}
                <td />
                {xemTien && <td />}
              </tr>
              <tr className="[&>td]:border [&>td]:px-2 [&>td]:py-1.5">
                <td colSpan={xemTien ? 8 : 5}>Số dư cuối kỳ</td>
                <td className={cn("text-right", so.cuoi.cuoiSl < 0 && "text-destructive")}>{soSo(so.cuoi.cuoiSl) || "0"}</td>
                {xemTien && <td className={cn("text-right", so.cuoi.cuoiGt < 0 && "text-destructive")}>{soSo(so.cuoi.cuoiGt)}</td>}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
