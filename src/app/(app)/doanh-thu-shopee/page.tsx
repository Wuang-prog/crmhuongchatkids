import { BadgeDollarSign, CircleCheck, Info, PackageX, Store, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { docKy } from "@/lib/ky-loc";
import { baoCaoSan } from "@/lib/doanh-thu-san";
import { doanhThuDonNhanh } from "@/lib/doanh-thu-don";
import { thayDoi, tiLe } from "@/lib/bao-cao-nhan-xet";
import { formatDateTime, formatMoney, formatMoneyCompact } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { KyLocForm } from "@/components/ky-loc-form";
import { MonthlyRevenueChart } from "@/components/charts-lazy";
import { pct, TheSo } from "@/components/sale-page-ui";
import { cn } from "@/lib/utils";

export const metadata = { title: "Doanh thu Shopee · HC CRM" };

/**
 * DOANH THU SHOPEE (05/10/2026 — chủ: "thêm phần doanh thu bên shopee vào CRM. Doanh thu
 * shopee có trên Nhanh. Để rõ shopee, để tách nguồn doanh thu"). Đơn Shopee kéo từ Nhanh
 * vào bảng riêng (lib/don-san.ts) — không lẫn vào doanh thu đơn CRM/Nhanh; trang này đặt
 * hai nguồn cạnh nhau. Lọc ngày / tháng / năm, so với kỳ trước.
 */
export default async function DoanhThuShopeePage({
  searchParams,
}: {
  searchParams: Promise<{ ky?: string; v?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "ke_toan"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const ky = docKy(sp.ky, sp.v);
  const [bc, crm] = await Promise.all([baoCaoSan(project.id, ky), doanhThuDonNhanh(project.id, ky.from, ky.to, user)]);
  const t = bc.tong;
  const tongHaiNguon = crm.doanhThu + t.doanhThu;
  const tongDonLen = t.soDon + t.huyHoan;

  return (
    <div className="space-y-3">
      <PageHeader
        icon={Store}
        title="Doanh thu Shopee"
        description={`${project.name} · ${ky.nhan} · so với ${bc.kyTruoc.nhan}${bc.capNhatLuc ? ` · cập nhật từ Nhanh ${formatDateTime(bc.capNhatLuc)}` : ""}`}
      />
      <KyLocForm kieu={ky.kieu} giaTri={ky.giaTri} />

      {bc.capNhatLuc == null && (
        <p className="hc-panel text-muted-foreground flex items-start gap-2 p-3 text-sm">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          Job này chưa có đơn Shopee nào trên Nhanh (hoặc chưa đồng bộ).
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <TheSo
          Icon={BadgeDollarSign}
          nhan="Doanh thu Shopee"
          giaTri={formatMoneyCompact(t.doanhThu)}
          phu={<SoSanh nay={t.doanhThu} truoc={bc.tongTruoc.doanhThu} />}
        />
        <TheSo
          Icon={CircleCheck}
          nhan="Đơn Shopee"
          giaTri={t.soDon.toLocaleString("vi-VN")}
          phu={`${t.thanhCong} đã giao · ${t.dangXuLy} đang xử lý · TB ${formatMoneyCompact(t.soDon ? t.doanhThu / t.soDon : null)}/đơn`}
        />
        <TheSo
          Icon={Wallet}
          nhan="Shop thực nhận"
          giaTri={formatMoneyCompact(t.thucNhan)}
          phu={`phí sàn ${formatMoneyCompact(t.phiSan)} (${pct(tiLe(t.phiSan, t.doanhThu))})`}
        />
        <TheSo
          Icon={PackageX}
          nhan="Huỷ / hoàn"
          giaTri={t.huyHoan.toLocaleString("vi-VN")}
          mau={t.huyHoan > 0 ? "text-rose-600" : undefined}
          phu={`${pct(tiLe(t.huyHoan, tongDonLen))} số đơn · ${formatMoneyCompact(t.tienHuyHoan)}`}
        />
      </div>

      {/* TÁCH NGUỒN DOANH THU — Shopee đứng riêng, cạnh đơn CRM/Nhanh. */}
      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 text-sm">Doanh thu theo nguồn · {ky.nhan}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-xs">
              <tr className="border-b">
                <th className="py-1.5 text-left font-medium">Nguồn</th>
                <th className="py-1.5 text-right font-medium">Số đơn</th>
                <th className="py-1.5 text-right font-medium">Doanh thu</th>
                <th className="py-1.5 text-right font-medium">Tỷ trọng</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              <tr className="border-b">
                <td className="py-1.5">Đơn CRM / Nhanh (sale, CSKH, page)</td>
                <td className="py-1.5 text-right">{crm.soDon.toLocaleString("vi-VN")}</td>
                <td className="py-1.5 text-right">{formatMoney(crm.doanhThu)}</td>
                <td className="py-1.5 text-right">{pct(tiLe(crm.doanhThu, tongHaiNguon))}</td>
              </tr>
              <tr className="border-b">
                <td className="py-1.5 font-medium text-orange-600 dark:text-orange-400">Shopee</td>
                <td className="py-1.5 text-right">{t.soDon.toLocaleString("vi-VN")}</td>
                <td className="py-1.5 text-right">{formatMoney(t.doanhThu)}</td>
                <td className="py-1.5 text-right">{pct(tiLe(t.doanhThu, tongHaiNguon))}</td>
              </tr>
              <tr className="font-semibold">
                <td className="py-1.5">Tổng</td>
                <td className="py-1.5 text-right">{(crm.soDon + t.soDon).toLocaleString("vi-VN")}</td>
                <td className="py-1.5 text-right">{formatMoney(tongHaiNguon)}</td>
                <td className="py-1.5 text-right">100%</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground mt-2 text-xs">
          Cùng luật tính: tiền hàng các đơn lên trong kỳ (sau chiết khấu, không gồm ship), trừ đơn huỷ/hoàn. Doanh thu ở
          Dashboard, Doanh số, Sale &amp; CSKH vẫn là riêng đơn CRM/Nhanh — Shopee không có SĐT khách nên không gắn khách/nhân viên.
        </p>
      </section>

      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 text-sm">Doanh thu Shopee theo {ky.kieu === "nam" ? "tháng" : "ngày"}</h2>
        <MonthlyRevenueChart
          data={bc.theoMoc.map((m) => ({ label: ky.kieu === "nam" ? `T${Number(m.khoa.slice(5))}` : m.nhan, revenue: m.doanhThu }))}
        />
      </section>

      <div className="grid gap-3 lg:grid-cols-3">
        <section className="hc-panel p-3 lg:col-span-2">
          <h2 className="font-heading mb-2 text-sm">Sản phẩm bán trên Shopee</h2>
          {bc.sanPham.length === 0 ? (
            <p className="text-muted-foreground text-sm">Chưa có đơn trong kỳ.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-muted-foreground text-xs">
                  <tr className="border-b">
                    <th className="py-1.5 text-left font-medium">Sản phẩm</th>
                    <th className="py-1.5 text-right font-medium">SL</th>
                    <th className="py-1.5 text-right font-medium">Đơn</th>
                    <th className="py-1.5 text-right font-medium">Doanh thu</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {bc.sanPham.map((s) => (
                    <tr key={s.ten} className="border-b last:border-0">
                      <td className="py-1.5">
                        {s.ten}
                        {s.ma && <span className="text-muted-foreground ml-1 font-mono text-[11px]">{s.ma}</span>}
                      </td>
                      <td className="py-1.5 text-right">{s.sl.toLocaleString("vi-VN")}</td>
                      <td className="py-1.5 text-right">{s.soDon.toLocaleString("vi-VN")}</td>
                      <td className="py-1.5 text-right">{formatMoney(s.tien)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="hc-panel p-3">
          <h2 className="font-heading mb-2 text-sm">Theo shop Shopee</h2>
          <ul className="space-y-1.5 text-sm">
            {bc.shop.map((s) => (
              <li key={s.shopId} className="flex justify-between gap-2 tabular-nums">
                <span className="font-mono text-xs">Shop {s.shopId}</span>
                <span>
                  {s.soDon} đơn · {formatMoneyCompact(s.doanhThu)}
                </span>
              </li>
            ))}
            {bc.shop.length === 0 && <li className="text-muted-foreground">—</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}

function SoSanh({ nay, truoc }: { nay: number; truoc: number }) {
  const d = thayDoi(nay, truoc);
  if (d == null) return <span>kỳ trước {formatMoneyCompact(truoc)}</span>;
  return (
    <span className={cn(d >= 0 ? "text-emerald-600" : "text-rose-600")}>
      {d >= 0 ? "▲" : "▼"} {Math.abs(d).toFixed(0)}% so với kỳ trước
    </span>
  );
}
