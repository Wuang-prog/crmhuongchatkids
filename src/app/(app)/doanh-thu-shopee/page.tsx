import { BadgeDollarSign, CircleCheck, Coins, Info, Megaphone, PackageX, Store, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { xemGiaVon } from "@/lib/quyen-tai-chinh";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { docKy } from "@/lib/ky-loc";
import { baoCaoSan, chiPhiDonSanKy } from "@/lib/doanh-thu-san";
import { tenTrangThaiNhanh } from "@/lib/nhanh-trang-thai";
import { docSoHien, HienThem } from "@/components/hien-them";
import { vnDateString } from "@/lib/format";
import { NhapAdsShopee } from "./nhap-ads-shopee";
import { doanhThuDonNhanh } from "@/lib/doanh-thu-don";
import { thayDoi, tiLe } from "@/lib/bao-cao-nhan-xet";
import { formatDateTime, formatMoney, formatMoneyCompact } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { KyLocForm } from "@/components/ky-loc-form";
import { MonthlyRevenueChart } from "@/components/charts-lazy";
import { pct, TheSo } from "@/components/sale-page-ui";
import { cn } from "@/lib/utils";

export const metadata = { title: "Doanh thu Shopee · Hương Chất Kids - CRM" };

/**
 * DOANH THU SHOPEE (05/10/2026 — chủ: "thêm phần doanh thu bên shopee vào CRM. Doanh thu
 * shopee có trên Nhanh. Để rõ shopee, để tách nguồn doanh thu"). Đơn Shopee kéo từ Nhanh
 * vào bảng riêng (lib/don-san.ts) — không lẫn vào doanh thu đơn CRM/Nhanh; trang này đặt
 * hai nguồn cạnh nhau. Lọc ngày / tháng / năm, so với kỳ trước.
 */
export default async function DoanhThuShopeePage({
  searchParams,
}: {
  searchParams: Promise<{ ky?: string; v?: string; n?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "ke_toan"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const ky = docKy(sp.ky, sp.v);
  const [bc, crm, cp] = await Promise.all([
    baoCaoSan(project.id, ky),
    doanhThuDonNhanh(project.id, ky.from, ky.to, user),
    chiPhiDonSanKy(project.id, ky),
  ]);
  const soHien = docSoHien(sp.n);
  const coQuyenNhap = user.role === "admin" || user.role === "ql";
  // QL (30/10/2026): không xem giá vốn / tổng chi phí / lợi nhuận Shopee — còn doanh thu, phí sàn, ads.
  const day = xemGiaVon(user.role);
  const cong = (f: (d: (typeof cp.dong)[number]) => number) => cp.dong.reduce((a, d) => a + f(d), 0);
  const t = bc.tong;
  const tongChiPhi = t.phiSan + cp.adsKy + cp.tongGiaVon;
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

      {/* CHI PHÍ & LỢI NHUẬN SHOPEE (22/10/2026) — ads nhập tay phân bổ theo tiền hàng, giá vốn Nhanh. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <TheSo
          Icon={Megaphone}
          nhan="Chi phí ads Shopee"
          giaTri={formatMoneyCompact(cp.adsKy)}
          mau={cp.adsKy ? undefined : "text-amber-600"}
          phu={
            cp.adsKy
              ? `${pct(tiLe(cp.adsKy, t.doanhThu))} doanh thu · TB ${formatMoneyCompact(t.soDon ? cp.adsKy / t.soDon : null)}/đơn`
              : "chưa nhập trong kỳ"
          }
        />
        {day && (
        <>
        <TheSo
          Icon={Coins}
          nhan="Giá vốn hàng bán"
          giaTri={formatMoneyCompact(cp.tongGiaVon)}
          phu={
            cp.giaVonPhanTram != null
              ? `theo % giá vốn đã khai: ${cp.giaVonPhanTram}% tiền hàng`
              : `giá vốn Nhanh${cp.soThieuGiaVon ? ` · ${cp.soThieuGiaVon} đơn thiếu` : ""} — nên khai % giá vốn`
          }
        />
        <TheSo
          Icon={Wallet}
          nhan="Tổng chi phí Shopee"
          giaTri={formatMoneyCompact(tongChiPhi)}
          phu={`phí sàn + ads + giá vốn · ${pct(tiLe(tongChiPhi, t.doanhThu))} doanh thu`}
        />
        <TheSo
          Icon={BadgeDollarSign}
          nhan="Lợi nhuận tạm tính"
          giaTri={formatMoneyCompact(cp.tongLoiNhuan)}
          mau={cp.tongLoiNhuan < 0 ? "text-rose-600" : "text-emerald-600"}
          phu={`thực nhận − ads − giá vốn · ${pct(tiLe(cp.tongLoiNhuan, t.doanhThu))} doanh thu`}
        />
        </>
        )}
      </div>
      {coQuyenNhap && (
        <section className="hc-panel p-3">
          <h2 className="font-heading mb-2 text-sm">Nhập chi phí ads Shopee</h2>
          <NhapAdsShopee projectId={project.id} homNay={vnDateString()} />
          <p className="text-muted-foreground mt-2 text-xs">
            Nhanh không có tiền quảng cáo Shopee — nhập theo ngày (hoá đơn Shopee Ads). Lưu vào mục Marketing · chi phí, loại
            “Quảng cáo Shopee”; xoá / sửa ở đó.
          </p>
        </section>
      )}

      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 text-sm">Chi phí từng đơn Shopee · {ky.nhan}</h2>
        {cp.dong.length === 0 ? (
          <p className="text-muted-foreground text-sm">Chưa có đơn trong kỳ.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground text-xs">
                <tr className="border-b text-right">
                  <th className="py-1.5 pr-2 text-left font-medium">Đơn</th>
                  <th className="py-1.5 pr-2 font-medium">Tiền hàng</th>
                  <th className="py-1.5 pr-2 font-medium">Phí sàn</th>
                  <th className="py-1.5 pr-2 font-medium">Thực nhận</th>
                  <th className="py-1.5 pr-2 font-medium">Ads phân bổ</th>
                  {day && <th className="py-1.5 pr-2 font-medium">Giá vốn</th>}
                  {day && <th className="py-1.5 font-medium">Lợi nhuận</th>}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {cp.dong.slice(0, soHien).map((d) => (
                  <tr key={d.id} className="border-b text-right last:border-0">
                    <td className="py-1.5 pr-2 text-left">
                      <span className="font-mono text-xs">{d.maSan ?? d.maNhanh}</span>
                      <span className="text-muted-foreground block text-[11px]">
                        {formatDateTime(d.luc)} · {tenTrangThaiNhanh(d.trangThaiNhanh) ?? d.trangThai} · {d.soLuong} SP
                      </span>
                    </td>
                    <td className="py-1.5 pr-2">{formatMoney(d.tienHang)}</td>
                    <td className="py-1.5 pr-2 whitespace-nowrap text-rose-600">
                      −{formatMoney(d.phiSan + d.phiKhac)}
                      <span className="text-muted-foreground block text-[11px]">{pct(tiLe(d.phiSan + d.phiKhac, d.tienHang))}</span>
                    </td>
                    <td className="py-1.5 pr-2">{formatMoney(d.thucNhanTinh)}</td>
                    <td className="py-1.5 pr-2 text-rose-600">{d.adsPhanBo ? `−${formatMoney(d.adsPhanBo)}` : "—"}</td>
                    {day && (
                      <td className="py-1.5 pr-2 text-rose-600" title={d.thieuGiaVon ? "Có sản phẩm chưa có giá vốn trên Nhanh" : undefined}>
                        {d.giaVon ? `−${formatMoney(d.giaVon)}` : "—"}
                        {d.thieuGiaVon && <span className="text-amber-600"> *</span>}
                      </td>
                    )}
                    {day && (
                      <td className={cn("py-1.5 font-semibold", d.loiNhuan < 0 ? "text-rose-600" : "text-emerald-700 dark:text-emerald-400")}>
                        {formatMoney(d.loiNhuan)}
                        <span className="text-muted-foreground block text-[11px] font-normal">{d.tyLeLoiNhuan == null ? "" : `${d.tyLeLoiNhuan}%`}</span>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot className="tabular-nums">
                <tr className="border-t text-right font-semibold">
                  <td className="py-1.5 pr-2 text-left">Tổng {cp.dong.length.toLocaleString("vi-VN")} đơn</td>
                  <td className="py-1.5 pr-2">{formatMoney(cong((d) => d.tienHang))}</td>
                  <td className="py-1.5 pr-2 text-rose-600">−{formatMoney(cong((d) => d.phiSan + d.phiKhac))}</td>
                  <td className="py-1.5 pr-2">{formatMoney(cong((d) => d.thucNhanTinh))}</td>
                  <td className="py-1.5 pr-2 text-rose-600">−{formatMoney(cp.adsKy)}</td>
                  {day && <td className="py-1.5 pr-2 text-rose-600">−{formatMoney(cp.tongGiaVon)}</td>}
                  {day && (
                    <td className={cn("py-1.5", cp.tongLoiNhuan < 0 ? "text-rose-600" : "text-emerald-700 dark:text-emerald-400")}>
                      {formatMoney(cp.tongLoiNhuan)}
                    </td>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <HienThem
          dangHien={soHien}
          tong={cp.dong.length}
          href={(n) => `/doanh-thu-shopee?${new URLSearchParams({ ky: ky.kieu, v: ky.giaTri, n: String(n) })}`}
        />
        <p className="text-muted-foreground mt-2 text-xs">
          Phí sàn = khoản Shopee trừ (hoa hồng + phí dịch vụ + phí thanh toán — Nhanh chỉ trả về một con số tổng). Ads phân bổ =
          chi phí ads Shopee trong kỳ chia theo tỷ lệ tiền hàng từng đơn.{" "}
          {day && (
            <>
              Giá vốn ={" "}
              {cp.giaVonPhanTram != null
                ? `tiền hàng × ${cp.giaVonPhanTram}% (% giá vốn khai ở Marketing · chi phí, cùng cách Dashboard)`
                : `giá vốn bình quân trên Nhanh (hoặc admin sửa ở Kho) × số lượng${cp.soThieuGiaVon ? "; * = sản phẩm chưa có giá vốn" : ""}`}
              .{" "}
            </>
          )}
          Không gồm đơn huỷ /
          hoàn.
        </p>
      </section>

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
