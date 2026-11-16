import Link from "next/link";
import { BadgeDollarSign, Clock, FileSpreadsheet, Handshake, PackageCheck, PackageX, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { baoCaoCtv } from "@/lib/doanh-thu-ctv";
import { tongThongKeDoiTac } from "@/lib/don-web-thuan";
import { laMaDoiTac } from "@/lib/web-ket-noi";
import { formatDateTime, formatMoney, resolvePeriod, vnDateString } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { PeriodFilter } from "@/components/period-filter";
import { StatTile } from "@/components/stat-tile";
import { EmptyState } from "@/components/empty-state";
import { NutInXuat } from "@/components/nut-in-xuat";
import { cn } from "@/lib/utils";

export const metadata = { title: "Doanh thu CTV · Hương Chất Kids - CRM" };

const ngay = (iso: string) => vnDateString(new Date(iso)).split("-").reverse().join("/");

/**
 * DOANH THU CTV (10/11/2026 — chủ: "tổng hợp doanh thu đơn về của từng CTV để tính lương"). Một chỗ thay cho việc mở CRM rồi mở
 * web tra từng đơn: mỗi CTV một dòng, bấm mã ra từng đơn (đơn web → đơn Nhanh đầu → trạng thái → tiền), có Excel. Số ở lib/doanh-thu-ctv.ts.
 */
export default async function DoanhThuCtvPage({ searchParams }: { searchParams: Promise<{ ctv?: string; period?: string; from?: string; to?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "ke_toan"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const ctv = laMaDoiTac(sp.ctv) ? sp.ctv : "";
  const ky = resolvePeriod(sp.period ?? "month", sp.from, sp.to);
  const { tong: tatCa, dong: moiDong } = await baoCaoCtv(project.id, ky.from, ky.to);
  const tong = ctv ? tatCa.filter((t) => t.ma === ctv) : tatCa;
  const dong = ctv ? moiDong.filter((d) => d.ctv === ctv) : moiDong;
  const t = tongThongKeDoiTac(tong);
  const giuKy = { ...(sp.period ? { period: sp.period } : {}), ...(sp.from ? { from: sp.from } : {}), ...(sp.to ? { to: sp.to } : {}) };
  const hrefMa = (ma: string) => `/doanh-thu-ctv?${new URLSearchParams({ ...giuKy, ...(ma ? { ctv: ma } : {}) })}`;
  const excel = `/api/export/doanh-thu-ctv?${new URLSearchParams({ project: String(project.id), ...giuKy, ...(ctv ? { ctv } : {}) })}`;
  const moHoSo = user.role !== "ke_toan";
  // 16/11/2026 — một file cho mọi job (đơn đối tác đi job riêng, vd TAM → HC COS).
  const excelTatCa = `/api/export/doanh-thu-ctv?${new URLSearchParams({ tatCaJob: "1", ...giuKy, ...(ctv ? { ctv } : {}) })}`;

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Handshake}
        title="Doanh thu CTV"
        description={`${project.name} · đơn khách đặt trên web qua link CTV. Mỗi đơn web chỉ tính đơn Nhanh ĐẦU; doanh thu tính lương = tiền hàng đơn giao thành công.`}
      />

      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <PeriodFilter period={ky.key} from={sp.from} to={sp.to} giuThem={{ ctv: ctv || undefined }} />
        <div className="ml-auto">
          <div className="flex flex-wrap items-center gap-2">
            <NutInXuat excel={excel} />
            {projects.length > 1 && (
              <Button asChild size="sm" variant="outline" className="h-9 pointer-coarse:h-11">
                <a href={excelTatCa} download>
                  <FileSpreadsheet className="size-4" /> Excel tất cả job
                </a>
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 print:hidden">
        <StatTile label="Doanh thu tính lương" value={formatMoney(t.doanhThuDaGiao)} icon={BadgeDollarSign} sub={`${t.daGiao} đơn giao thành công`} />
        <StatTile label="Đơn web CTV" value={String(t.soDon)} icon={Handshake} sub={`giá trị đặt ${formatMoney(t.giaTriWeb)}`} />
        <StatTile label="Đang xử lý / giao" value={String(t.dangXuLy)} icon={Clock} sub="chưa tính lương — chờ giao xong" />
        <StatTile label="Chưa lên đơn" value={String(t.chuaLen)} icon={PackageCheck} sub="đơn web chưa có đơn Nhanh" />
        <StatTile label="Hoàn / huỷ" value={String(t.hoanHuy)} icon={PackageX} sub="không tính lương" />
      </div>

      <section className="hc-panel hc-vung-in space-y-3 p-3">
        <header className="text-center">
          <h2 className="font-heading text-base font-bold tracking-wide uppercase">Tổng hợp doanh thu CTV</h2>
          <p className="text-muted-foreground text-xs italic">
            {project.name} · {ky.label}: đơn đặt từ {ngay(ky.from.toISOString())} đến {ngay(ky.to.toISOString())}
            {ctv ? ` · CTV ${ctv}` : ""}
          </p>
        </header>

        {tatCa.length > 1 && (
          <div className="flex flex-wrap gap-1.5 print:hidden">
            {["", ...tatCa.map((x) => x.ma)].map((ma) => (
              <Link
                key={ma || "tat-ca"}
                href={hrefMa(ma)}
                aria-current={ctv === ma ? "true" : undefined}
                className={cn("rounded-md border px-2.5 py-1 text-xs font-medium", ctv === ma ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted")}
              >
                {ma || "Tất cả CTV"}
              </Link>
            ))}
          </div>
        )}

        {tong.length === 0 ? (
          <EmptyState icon={Handshake} title="Chưa có đơn CTV trong kỳ" description="Đơn khách đặt qua link CTV (huongchatkids.vn/?aff=MÃ) sẽ hiện ở đây." />
        ) : (
          <>
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full min-w-[760px] border-collapse text-sm tabular-nums">
                <thead className="bg-muted text-xs">
                  <tr className="[&>th]:border [&>th]:px-2 [&>th]:py-1.5 [&>th]:font-semibold [&>th]:text-right [&>th:first-child]:text-left">
                    <th>Mã CTV</th>
                    <th>Đơn web</th>
                    <th>Giá trị đặt web</th>
                    <th>Chưa lên đơn</th>
                    <th>Đang xử lý</th>
                    <th>Hoàn / huỷ</th>
                    <th>Giao thành công</th>
                    <th>Doanh thu tính lương</th>
                  </tr>
                </thead>
                <tbody>
                  {tong.map((x) => (
                    <tr key={x.ma} className="hover:bg-muted/50 [&>td]:border [&>td]:px-2 [&>td]:py-1.5 [&>td]:text-right [&>td:first-child]:text-left">
                      <td>
                        <Link href={hrefMa(x.ma)} className="text-primary font-mono font-semibold hover:underline">
                          {x.ma}
                        </Link>
                      </td>
                      <td>{x.soDon}</td>
                      <td>{formatMoney(x.giaTriWeb)}</td>
                      <td>{x.chuaLen || ""}</td>
                      <td>{x.dangXuLy || ""}</td>
                      <td>{x.hoanHuy || ""}</td>
                      <td>{x.daGiao || ""}</td>
                      <td className="font-semibold">{formatMoney(x.doanhThuDaGiao)}</td>
                    </tr>
                  ))}
                </tbody>
                {tong.length > 1 && (
                  <tfoot className="bg-muted font-semibold">
                    <tr className="[&>td]:border [&>td]:px-2 [&>td]:py-1.5 [&>td]:text-right [&>td:first-child]:text-left">
                      <td>Tổng ({tong.length} CTV)</td>
                      <td>{t.soDon}</td>
                      <td>{formatMoney(t.giaTriWeb)}</td>
                      <td>{t.chuaLen || ""}</td>
                      <td>{t.dangXuLy || ""}</td>
                      <td>{t.hoanHuy || ""}</td>
                      <td>{t.daGiao || ""}</td>
                      <td>{formatMoney(t.doanhThuDaGiao)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            <h3 className="font-heading pt-2 text-sm font-semibold">Chi tiết từng đơn ({dong.length})</h3>
            <div className="max-h-[70vh] overflow-auto rounded-md border">
              <table className="w-full min-w-[900px] border-collapse text-sm tabular-nums">
                <thead className="bg-muted sticky top-0 z-10 text-xs">
                  <tr className="[&>th]:border [&>th]:px-2 [&>th]:py-1.5 [&>th]:text-left [&>th]:font-semibold">
                    <th>Ngày đặt</th>
                    <th>Mã CTV</th>
                    <th>Mã đơn web</th>
                    <th>Khách</th>
                    <th className="text-right!">Giá trị đặt web</th>
                    <th>Đơn Nhanh</th>
                    <th>Trạng thái</th>
                    <th className="text-right!">Tiền hàng</th>
                    <th>Tính lương</th>
                  </tr>
                </thead>
                <tbody>
                  {dong.map((d) => (
                    <tr key={d.leadId} className="hover:bg-muted/50 [&>td]:border [&>td]:px-2 [&>td]:py-1.5">
                      <td className="whitespace-nowrap">{formatDateTime(d.luc)}</td>
                      <td className="font-mono text-xs font-semibold">{d.ctv}</td>
                      <td className="font-mono text-xs">{d.maWeb}</td>
                      <td>
                        {moHoSo ? (
                          <Link href={`/khach-hang/${d.hoSoId}`} className="hover:underline">
                            {d.khach}
                          </Link>
                        ) : (
                          d.khach
                        )}
                      </td>
                      <td className="text-right">{formatMoney(d.giaTriWeb)}</td>
                      <td className="whitespace-nowrap">
                        {d.don ? (
                          <Link href={`/tinh-trang-don/${d.don.id}`} className="text-primary font-mono text-xs hover:underline">
                            #{d.don.ma}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground text-xs">chưa lên đơn</span>
                        )}
                      </td>
                      <td className="text-xs">{d.don?.tenTrangThai ?? ""}</td>
                      <td className="text-right">{d.don ? formatMoney(d.don.tien) : ""}</td>
                      <td>
                        {d.tinhLuong ? (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-xs text-emerald-700 dark:text-emerald-300">Có</span>
                        ) : (
                          <span className="text-muted-foreground text-xs">{d.don && ["huy", "tra_hang"].includes(d.don.trangThai) ? "Không" : "Chờ giao"}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <p className="text-muted-foreground flex items-start gap-1.5 text-xs print:hidden">
        <Tag className="mt-0.5 size-3.5 shrink-0" />
        <span>
          Trên Nhanh: đơn CTV lên từ CRM được gắn nhãn <b>CTV</b> và nhãn <b>CTV &lt;MÃ&gt;</b> (vd &quot;CTV TAM&quot;) nếu nhãn đó đã được tạo ở
          Nhanh → Đơn hàng → Nhãn. Lọc đơn trên Nhanh theo nhãn là ra đơn của từng CTV. Đơn lên từ trước 10/11/2026 hoặc lên thẳng trên
          Nhanh được ghép theo SĐT khách.
        </span>
      </p>
    </div>
  );
}
