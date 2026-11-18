import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  BadgeDollarSign,
  CalendarCheck,
  ClipboardCheck,
  HeartHandshake,
  PackageCheck,
  PhoneCall,
  Target,
  TrendingUp,
  UserRoundX,
  UserSquare2,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { docKy, homNayVn } from "@/lib/ky-loc";
import { dkDonCuaNguoi, sanPhamCuaDon, soLieuMoiNguoi } from "@/lib/doanh-thu-team";
import { dsNhanVienBan, hieuQuaCham, laNhomCham, NHAN_VAI_TRO, theoNgay } from "@/lib/ho-so-sale";
import { soLieuCskh } from "@/lib/so-lieu-cskh";
import { docNhatKy } from "@/lib/nhat-ky-lam-viec";
import { formatMoney, formatMoneyCompact } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { KyLocForm } from "@/components/ky-loc-form";
import { MonthlyRevenueChart } from "@/components/charts-lazy";
import { BangSanPham, pct, TheSo } from "@/components/sale-page-ui";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DonKhongTinh } from "@/components/don-khong-tinh";
import { docChucDanh } from "@/lib/chuc-danh";
import { ChucDanhBadge } from "@/components/chuc-danh-badge";
import { tenChucDanh } from "@/lib/chuc-danh-thuan";

export const metadata = { title: "Hồ sơ nhân viên · Hương Chất Kids - CRM" };

const TEN_VIEC: Record<string, { ten: string; mau: string }> = {
  goi: { ten: "Gọi", mau: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200" },
  note: { ten: "Ghi chú", mau: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200" },
  cham_soc: { ten: "Chăm sóc", mau: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200" },
  doi_trang_thai: { ten: "Trạng thái", mau: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" },
  len_don: { ten: "Lên đơn", mau: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200" },
  tai_mua: { ten: "Tái mua", mau: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200" },
};
const NGAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const tiLe = (tu: number, mau: number) => (mau > 0 ? Math.round((tu / mau) * 1000) / 10 : null);

/**
 * HỒ SƠ MỘT NHÂN VIÊN (02/10/2026): doanh thu theo kỳ (ngày/tháng/năm) + biểu đồ theo ngày,
 * sản phẩm bán được, bảng THEO NGÀY (data chăm, gọi, ghi chú, việc chăm xong, đơn, doanh
 * thu), HOẠT ĐỘNG CHI TIẾT của một ngày (giờ · việc · khách · nội dung). CSKH / Resale có
 * thêm khối HIỆU QUẢ CHĂM SÓC. Số liệu: lib/ho-so-sale.ts. Chỉ admin / QL.
 */
export default async function HoSoNhanVien({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ky?: string; v?: string; ngay?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const { id } = await params;
  const sp = await searchParams;
  const nv = (await dsNhanVienBan(project.id)).find((u) => u.id === Number(id));
  const cdNv = nv ? ((await docChucDanh([nv.id]).catch(() => new Map())).get(nv.id) ?? null) : null;
  if (!nv) notFound();
  const ky = docKy(sp.ky, sp.v);
  // Hoạt động chi tiết mặc định theo ngày đang xem khi kỳ là "ngày" (10/10/2026), không phải hôm nay.
  const ngay = NGAY_RE.test(sp.ngay ?? "") ? sp.ngay! : ky.kieu === "ngay" ? ky.giaTri : homNayVn();
  const cham = laNhomCham(nv.role);

  const { ds, nguoi } = await soLieuMoiNguoi(project.id, ky, user);
  const n = nguoi.find((x) => x.userId === nv.id) ?? null;
  const dongNs = n ? ds.find((d) => d.id === n.id)! : null;
  const dk = dkDonCuaNguoi(dongNs ? [dongNs] : [], "s", nv.id);

  const [ngayRows, sanPham, hq, giu, hoatDong] = await Promise.all([
    theoNgay(project.id, nv.id, ky, user, dk),
    sanPhamCuaDon(project.id, ky, user, dk),
    cham ? hieuQuaCham(project.id, nv.id, ky, user, dk) : null,
    cham ? soLieuCskh(project.id, nv.id, ky, user) : null,
    docNhatKy(project.id, user, { tu: ngay, den: ngay, nhanVien: nv.id, loaiKhach: "", loaiViec: "", q: "", ganNhat: false }, 300),
  ]);

  const doanhThu = n?.doanhThu ?? ngayRows.reduce((t, r) => t + r.doanhThu, 0);
  const soDon = n?.soDon ?? ngayRows.reduce((t, r) => t + r.soDon, 0);
  // Biểu đồ: ĐỦ mọi ngày của kỳ (kỳ năm → theo tháng).
  const theoKhoa = new Map<string, number>();
  for (const r of ngayRows) {
    const k = ky.kieu === "nam" ? r.ngay.slice(0, 7) : r.ngay;
    theoKhoa.set(k, (theoKhoa.get(k) ?? 0) + r.doanhThu);
  }
  const bieuDo: { label: string; revenue: number }[] = [];
  if (ky.kieu === "nam") {
    for (let i = 1; i <= 12; i++) {
      const k = `${ky.giaTri}-${String(i).padStart(2, "0")}`;
      bieuDo.push({ label: `T${i}`, revenue: theoKhoa.get(k) ?? 0 });
    }
  } else {
    for (let t = ky.from.getTime(); t <= ky.to.getTime(); t += 86_400_000) {
      const k = new Date(t + 7 * 3600_000).toISOString().slice(0, 10);
      bieuDo.push({ label: ddmm(k), revenue: theoKhoa.get(k) ?? 0 });
    }
  }
  const ngayCoCham = ngayRows.filter((r) => r.dataCham > 0);
  const tbDataNgay = ngayCoCham.length ? Math.round((ngayCoCham.reduce((t, r) => t + r.dataCham, 0) / ngayCoCham.length) * 10) / 10 : 0;
  const demLoai = (types: string[]) => hoatDong.filter((h) => types.includes(h.loai)).length;
  const khachTrongNgay = new Set(hoatDong.map((h) => h.leadId)).size;

  return (
    <div className="space-y-3">
      <PageHeader
        icon={UserSquare2}
        title={
          <span className="flex items-center gap-2">
            <Link href={`/ho-so-sale?ky=${ky.kieu}&v=${ky.giaTri}`} className="text-muted-foreground hover:text-foreground" aria-label="Về danh sách">
              <ArrowLeft className="size-4" />
            </Link>
            {nv.ten}
            {cdNv && <ChucDanhBadge ma={cdNv.ma} doanhThu={cdNv.doanhThu} />}
          </span>
        }
        description={`${cdNv ? `${tenChucDanh(cdNv.ma)} (doanh thu tháng trước ${formatMoneyCompact(cdNv.doanhThu)}) · ` : ""}${NHAN_VAI_TRO[nv.role] ?? nv.role} · @${nv.username}${nv.active ? "" : " · đã khoá"} · ${project.name} · ${ky.nhan}`}
      />
      <KyLocForm kieu={ky.kieu} giaTri={ky.giaTri} />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <TheSo nhan="Doanh thu" Icon={BadgeDollarSign} giaTri={formatMoney(doanhThu)} mau="text-emerald-600 dark:text-emerald-400" phu="tiền hàng đơn lên trong kỳ, trừ huỷ / hoàn / thất bại" />
        <TheSo nhan="Số đơn" Icon={PackageCheck} giaTri={soDon.toLocaleString("vi-VN")} phu={`TB ${formatMoneyCompact(soDon ? Math.round(doanhThu / soDon) : null)}/đơn`} />
        <TheSo
          nhan="Mục tiêu"
          Icon={Target}
          giaTri={n?.mucTieu != null ? formatMoneyCompact(n.mucTieu) : "Chưa đặt"}
          phu={n?.dat != null ? `đạt ${pct(n.dat)}` : "đặt ở Doanh thu team"}
        />
        <TheSo
          nhan={cham ? "Khách giao chăm" : "Tin nhắn nhận"}
          Icon={cham ? HeartHandshake : PhoneCall}
          giaTri={(n?.tinNhan ?? 0).toLocaleString("vi-VN")}
          phu={`hiệu suất ${pct(n?.hieuSuat)} đơn/${cham ? "khách" : "tin"}`}
        />
      </div>
      <DonKhongTinh projectId={project.id} from={ky.from} to={ky.to} user={user} dk={dk} />

      {cham && hq && giu && (
        <section className="hc-panel space-y-2 p-3">
          <h2 className="font-heading text-sm">Hiệu quả chăm sóc · {ky.nhan}</h2>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <TheSo nhan="Data chăm / ngày" Icon={CalendarCheck} giaTri={tbDataNgay.toLocaleString("vi-VN")} phu={`TB trên ${ngayCoCham.length} ngày có làm`} />
            <TheSo nhan="Khách đã chăm" Icon={HeartHandshake} giaTri={hq.khachCham.toLocaleString("vi-VN")} phu="gọi / ghi chú / chăm sóc trong kỳ" />
            <TheSo
              nhan="Chăm ra đơn"
              Icon={TrendingUp}
              giaTri={pct(tiLe(hq.khachRaDon, hq.khachCham))}
              mau="text-emerald-600 dark:text-emerald-400"
              phu={`${hq.khachRaDon} khách mua sau khi chăm · ${formatMoneyCompact(hq.doanhThuTuCham)}`}
            />
            <TheSo
              nhan="Việc chăm đúng hạn"
              Icon={ClipboardCheck}
              giaTri={pct(tiLe(hq.viecXongDungHan, hq.viecDenHan))}
              phu={`${hq.viecXong}/${hq.viecDenHan} việc D3–D60 đến hạn đã xong`}
            />
            <TheSo nhan="Đang giữ" Icon={HeartHandshake} giaTri={giu.dangGiu.toLocaleString("vi-VN")} phu={`nhận mới trong kỳ: ${giu.nhanTrongKy}`} />
            <TheSo
              nhan="Chưa chăm lần nào"
              Icon={UserRoundX}
              giaTri={giu.chuaCham.toLocaleString("vi-VN")}
              mau={giu.chuaCham > 0 ? "text-rose-600 dark:text-rose-400" : undefined}
              phu={`${pct(tiLe(giu.chuaCham, giu.dangGiu))} khách đang giữ`}
            />
            <TheSo nhan="Việc hôm nay" Icon={CalendarCheck} giaTri={giu.viecHomNay.toLocaleString("vi-VN")} phu={`quá hạn chưa xong: ${giu.viecQuaHan}`} />
          </div>
        </section>
      )}

      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 text-sm">Doanh thu theo {ky.kieu === "nam" ? "tháng" : "ngày"}</h2>
        <MonthlyRevenueChart data={bieuDo} />
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="hc-panel overflow-hidden">
          <h2 className="font-heading border-b px-3 py-2 text-sm">Theo ngày · {ky.nhan}</h2>
          {ngayRows.length === 0 ? (
            <p className="text-muted-foreground px-3 py-4 text-sm">Chưa có hoạt động hay đơn nào trong kỳ.</p>
          ) : (
            <div className="max-h-[28rem] overflow-auto">
              <table className="w-full text-sm">
                <thead className="text-muted-foreground bg-card sticky top-0 border-b text-left text-xs">
                  <tr>
                    <th className="px-3 py-2 font-medium">Ngày</th>
                    <th className="px-2 py-2 text-right font-medium">{cham ? "Data chăm" : "Khách làm"}</th>
                    <th className="px-2 py-2 text-right font-medium">Gọi</th>
                    <th className="px-2 py-2 text-right font-medium">Ghi chú</th>
                    {cham && <th className="px-2 py-2 text-right font-medium">Việc xong</th>}
                    <th className="px-2 py-2 text-right font-medium">Đơn</th>
                    <th className="px-3 py-2 text-right font-medium">Doanh thu</th>
                  </tr>
                </thead>
                <tbody>
                  {ngayRows.map((r) => (
                    <tr key={r.ngay} className={cn("border-b last:border-0", r.ngay === ngay && "bg-primary/5")}>
                      <td className="px-3 py-1.5">
                        <Link href={`/ho-so-sale/${nv.id}?ky=${ky.kieu}&v=${ky.giaTri}&ngay=${r.ngay}#hoat-dong`} className="hover:underline">
                          {ddmm(r.ngay)}
                        </Link>
                      </td>
                      <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{r.dataCham}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{r.goi}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{r.ghiChu}</td>
                      {cham && <td className="px-2 py-1.5 text-right tabular-nums">{r.viecXong}</td>}
                      <td className="px-2 py-1.5 text-right tabular-nums">{r.soDon}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{formatMoneyCompact(r.doanhThu)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <BangSanPham ds={sanPham} tieuDe={`Sản phẩm bán được · ${ky.nhan}`} />
      </div>

      <section id="hoat-dong" className="hc-panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <h2 className="font-heading text-sm">Hoạt động chi tiết · {ddmm(ngay)}/{ngay.slice(0, 4)}</h2>
          <form method="GET" className="ml-auto flex items-center gap-1.5">
            <input type="hidden" name="ky" value={ky.kieu} />
            <input type="hidden" name="v" value={ky.giaTri} />
            <Input type="date" name="ngay" defaultValue={ngay} className="h-8 w-40 pointer-coarse:h-11" aria-label="Chọn ngày" />
            <Button type="submit" size="sm" variant="outline" className="pointer-coarse:h-11">
              Xem
            </Button>
          </form>
        </div>
        <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 border-b px-3 py-2 text-xs">
          <span>
            <b className="text-foreground">{khachTrongNgay}</b> khách
          </span>
          <span>
            <b className="text-foreground">{demLoai(["goi"])}</b> cuộc gọi
          </span>
          <span>
            <b className="text-foreground">{demLoai(["note", "cham_soc"])}</b> ghi chú / chăm sóc
          </span>
          <span>
            <b className="text-foreground">{demLoai(["doi_trang_thai"])}</b> đổi trạng thái
          </span>
          <span>
            <b className="text-foreground">{demLoai(["len_don"])}</b> lên đơn
          </span>
          <span>
            <b className="text-foreground">{demLoai(["tai_mua"])}</b> tái mua
          </span>
        </div>
        {hoatDong.length === 0 ? (
          <p className="text-muted-foreground px-3 py-4 text-sm">Ngày này chưa ghi việc nào trên CRM.</p>
        ) : (
          <ul className="divide-y text-sm">
            {hoatDong.map((h) => (
              <li key={h.id} className="flex gap-3 px-3 py-2">
                <span className="text-muted-foreground w-11 shrink-0 pt-0.5 text-xs tabular-nums">
                  {new Date(h.luc).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" })}
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-semibold", TEN_VIEC[h.loai]?.mau)}>
                      {TEN_VIEC[h.loai]?.ten ?? h.loai}
                    </span>
                    <Link href={`/khach-hang/${h.leadId}`} className="font-medium hover:underline">
                      {h.ten}
                    </Link>
                    <span className="text-muted-foreground text-xs tabular-nums">{h.sdt}</span>
                  </div>
                  {h.noiDung && <p className="text-muted-foreground line-clamp-3 text-xs whitespace-pre-line">{h.noiDung}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
