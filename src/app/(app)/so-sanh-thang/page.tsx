import { ArrowDownRight, ArrowRight, ArrowUpRight, CircleAlert, CircleCheck, GitCompareArrows, Lightbulb } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { soSanhThang } from "@/lib/so-sanh-thang";
import { cham, chenhLech, type ChiSo } from "@/lib/so-sanh-thang-thuan";
import { homNayVn } from "@/lib/ky-loc";
import { thayDoi } from "@/lib/bao-cao-nhan-xet";
import { formatMoney, formatMoneyCompact } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { goiYKeHoach, tienDoKeHoach } from "@/lib/ke-hoach-thang";
import { DatMucTieu } from "./dat-muc-tieu";
import { TienDoKeHoachKhoi } from "./tien-do-ke-hoach";

export const metadata = { title: "So sánh tháng · Hương Chất Kids - CRM" };

const giaTri = (v: number | null, donVi: ChiSo["donVi"], ghiChu?: string) =>
  v == null
    ? "—"
    : donVi === "tien"
      ? formatMoney(v)
      : donVi === "pt"
        ? `${v.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`
        : `${v.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}${ghiChu ? ` ${ghiChu}` : ""}`;

const ddmm = (d: Date) => {
  const x = new Date(d.getTime() + 7 * 3_600_000);
  return `${String(x.getUTCDate()).padStart(2, "0")}/${String(x.getUTCMonth() + 1).padStart(2, "0")}`;
};

function Doi({ c }: { c: ChiSo }) {
  const d = chenhLech(c);
  const k = cham(c);
  if (d == null) return <span className="text-muted-foreground">—</span>;
  const Icon = d > 0 ? ArrowUpRight : d < 0 ? ArrowDownRight : ArrowRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-semibold tabular-nums", k === "tot" ? "text-emerald-600" : k === "xau" ? "text-rose-600" : "text-muted-foreground")}>
      <Icon className="size-3.5" aria-hidden />
      {d > 0 ? "+" : ""}
      {d.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}
      {c.donVi === "pt" ? " điểm" : "%"}
    </span>
  );
}

/**
 * SO SÁNH THÁNG (28/10/2026 — chủ: "Trong phần báo cáo hãy cho tôi thêm mục: So sánh … thể hiện hết tất cả chỉ số
 * của tháng này… doanh thu, sản lượng bán, doanh thu sale tháng trước, tồn kho tháng trước… việc nào đang làm tốt,
 * việc nào chưa tốt, cần cải thiện điều gì trong tháng tới"). lib/so-sanh-thang*.ts. Admin / QL.
 */
export default async function SoSanhThangPage({ searchParams }: { searchParams: Promise<{ thang?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const hienTai = homNayVn().slice(0, 7);
  const thang = sp.thang && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.thang) && sp.thang <= hienTai ? sp.thang : hienTai;
  const dsThang = Array.from({ length: 13 }, (_, i) => {
    const [y, m] = hienTai.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
  // Tháng đang chạy: thêm Tiến độ kế hoạch + Đặt mục tiêu tháng tới (28/10/2026, lib/ke-hoach-thang.ts).
  const laThangNay = thang === hienTai;
  const [s, tienDo, goiY] = await Promise.all([
    soSanhThang(project.id, thang, user),
    laThangNay ? tienDoKeHoach(project.id, user) : Promise.resolve(null),
    laThangNay ? goiYKeHoach(project.id, user) : Promise.resolve(null),
  ]);
  const k = s.khoang;
  const nhanNay = `T${Number(thang.slice(5))}/${thang.slice(0, 4)}`;
  const nhanTruoc = `T${Number(k.thangTruoc.slice(5))}/${k.thangTruoc.slice(0, 4)}`;
  const theo = (khoa: string) => s.chiSo.find((c) => c.khoa === khoa)!;
  const nhom = [...new Set(s.chiSo.map((c) => c.nhom))];

  return (
    <div className="space-y-3">
      <PageHeader
        icon={GitCompareArrows}
        title="So sánh tháng"
        description={`${project.name} · ${nhanNay} (${ddmm(k.nay.from)}–${ddmm(k.nay.to)}) so với cùng kỳ ${nhanTruoc} (${ddmm(k.cungKy.from)}–${ddmm(k.cungKy.to)})`}
      />
      <form className="hc-panel flex flex-wrap items-center gap-2 p-2.5" action="/so-sanh-thang">
        <label className="text-sm font-medium" htmlFor="thang">
          Tháng
        </label>
        <select id="thang" name="thang" defaultValue={thang} className="border-input bg-card h-9 rounded-md border px-2 text-sm pointer-coarse:h-11">
          {dsThang.map((t) => (
            <option key={t} value={t}>
              Tháng {Number(t.slice(5))}/{t.slice(0, 4)}
            </option>
          ))}
        </select>
        <Button type="submit" size="sm" className="pointer-coarse:h-11">
          Xem
        </Button>
        {k.dangChay && (
          <span className="text-muted-foreground text-xs">
            Tháng đang chạy ({k.soNgay}/{k.soNgayThang} ngày) — so cùng số ngày của tháng trước cho công bằng.
          </span>
        )}
      </form>

      {/* Ô tổng nhanh */}
      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {(["doanh_thu_tong", "so_don", "san_luong", "gia_tri_tb", s.xemGiaVon ? "loi_nhuan" : "chi_phi_pr", "ty_le_huy"] as const).map((khoa) => {
          const c = theo(khoa);
          return (
            <div key={khoa} className="hc-panel p-3">
              <p className="text-muted-foreground text-xs font-medium">{c.ten}</p>
              <p className="font-heading mt-1 text-xl font-bold tabular-nums">
                {c.donVi === "tien" && c.nay != null ? formatMoneyCompact(c.nay) : giaTri(c.nay, c.donVi, c.ghiChu)}
              </p>
              <p className="mt-0.5 text-xs">
                <Doi c={c} /> <span className="text-muted-foreground">vs {c.donVi === "tien" && c.truoc != null ? formatMoneyCompact(c.truoc) : giaTri(c.truoc, c.donVi)}</span>
              </p>
              {khoa === "doanh_thu_tong" && s.duBao && (
                <p className="text-muted-foreground mt-0.5 text-[11px]">
                  Dự báo cả tháng ~{formatMoneyCompact(s.duBao.doanhThuTong)}
                  {c.caThangTruoc ? ` · cả ${nhanTruoc}: ${formatMoneyCompact(c.caThangTruoc)}` : ""}
                </p>
              )}
              {khoa === "loi_nhuan" && s.giaVonPhanTram == null && <p className="text-[11px] text-amber-700 dark:text-amber-300">Chưa khai % giá vốn</p>}
            </div>
          );
        })}
      </div>

      {/* Đánh giá */}
      <div className="grid gap-3 lg:grid-cols-3">
        {(
          [
            ["Đang làm tốt", s.danhGia.tot, CircleCheck, "text-emerald-600", "Chưa có chỉ số nào tăng rõ."],
            ["Chưa tốt", s.danhGia.chuaTot, CircleAlert, "text-rose-600", "Không có chỉ số nào giảm rõ."],
            ["Cần cải thiện tháng tới", s.danhGia.caiThien, Lightbulb, "text-amber-600", "Giữ nhịp như hiện tại."],
          ] as const
        ).map(([tieuDe, ds, Icon, mau, rong]) => (
          <section key={tieuDe} className="hc-panel p-3">
            <h2 className={cn("font-heading mb-2 flex items-center gap-1.5 text-sm font-semibold", mau)}>
              <Icon className="size-4" aria-hidden /> {tieuDe}
            </h2>
            {ds.length === 0 ? (
              <p className="text-muted-foreground text-sm">{rong}</p>
            ) : (
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {ds.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      {tienDo && <TienDoKeHoachKhoi t={tienDo} />}
      {goiY && <DatMucTieu g={goiY} projectId={project.id} laAdmin={user.role === "admin"} />}

      {/* Bảng đầy đủ */}
      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 text-sm font-semibold">Tất cả chỉ số</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-xs">
              <tr className="border-b text-right">
                <th className="py-1.5 pr-2 text-left font-medium">Chỉ số</th>
                <th className="py-1.5 pr-2 font-medium">{nhanNay}</th>
                <th className="py-1.5 pr-2 font-medium">Cùng kỳ {nhanTruoc}</th>
                <th className="py-1.5 pr-2 font-medium">Thay đổi</th>
                {k.dangChay && <th className="py-1.5 font-medium max-sm:hidden">Cả {nhanTruoc}</th>}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {nhom.map((n) => [
                <tr key={`n-${n}`}>
                  <td colSpan={5} className="bg-muted/40 px-2 py-1 text-xs font-semibold">
                    {n}
                  </td>
                </tr>,
                ...s.chiSo
                  .filter((c) => c.nhom === n)
                  .map((c) => (
                    <tr key={c.khoa} className="border-b last:border-0 text-right">
                      <td className="py-1.5 pr-2 text-left">{c.ten}</td>
                      <td className="py-1.5 pr-2 font-medium">{giaTri(c.nay, c.donVi, c.ghiChu)}</td>
                      <td className="text-muted-foreground py-1.5 pr-2">{giaTri(c.truoc, c.donVi, c.ghiChu)}</td>
                      <td className="py-1.5 pr-2">
                        <Doi c={c} />
                      </td>
                      {k.dangChay && <td className="text-muted-foreground py-1.5 max-sm:hidden">{c.caThangTruoc != null ? giaTri(c.caThangTruoc, c.donVi) : ""}</td>}
                    </tr>
                  )),
              ])}
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground mt-2 text-xs">
          Xanh = tốt lên, đỏ = xấu đi (đổi trên 5%, hoặc trên 2 điểm với chỉ số dạng %). Doanh thu = tiền hàng đơn lên trong kỳ,
          trừ huỷ / hoàn.{s.xemGiaVon ? " Lợi nhuận tạm tính = doanh thu − giá vốn (% đã khai) − chi phí." : ""}
        </p>
      </section>

      <div className="grid gap-3 xl:grid-cols-2">
        <section className="hc-panel p-3">
          <h2 className="font-heading mb-2 text-sm font-semibold">Doanh thu từng nhân viên</h2>
          {s.sale.length === 0 ? (
            <p className="text-muted-foreground text-sm">Chưa có số liệu.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-muted-foreground text-xs">
                  <tr className="border-b text-right">
                    <th className="py-1.5 pr-2 text-left font-medium">Nhân viên</th>
                    <th className="py-1.5 pr-2 font-medium">{nhanNay}</th>
                    <th className="py-1.5 pr-2 font-medium">Cùng kỳ {nhanTruoc}</th>
                    <th className="py-1.5 font-medium">±</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {s.sale.map((x) => {
                    const d = thayDoi(x.nay, x.truoc);
                    return (
                      <tr key={x.ten} className="border-b last:border-0 text-right">
                        <td className="py-1.5 pr-2 text-left">
                          {x.ten} <span className="text-muted-foreground text-[11px]">{x.nhom === "sale" ? "Sale" : "CSKH"}</span>
                        </td>
                        <td className="py-1.5 pr-2 font-medium">
                          {formatMoney(x.nay)} <span className="text-muted-foreground block text-[11px]">{x.soDon} đơn</span>
                        </td>
                        <td className="text-muted-foreground py-1.5 pr-2">
                          {formatMoney(x.truoc)} <span className="block text-[11px]">{x.soDonTruoc} đơn</span>
                        </td>
                        <td className={cn("py-1.5 text-xs font-semibold", d == null ? "text-muted-foreground" : d >= 5 ? "text-emerald-600" : d <= -5 ? "text-rose-600" : "")}>
                          {d == null ? "mới" : `${d > 0 ? "+" : ""}${d}%`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="hc-panel p-3">
          <h2 className="font-heading mb-2 text-sm font-semibold">Doanh thu theo nguồn đơn (Nhanh)</h2>
          {s.nguon.length === 0 ? (
            <p className="text-muted-foreground text-sm">Chưa có số liệu.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-muted-foreground text-xs">
                <tr className="border-b text-right">
                  <th className="py-1.5 pr-2 text-left font-medium">Nguồn</th>
                  <th className="py-1.5 pr-2 font-medium">{nhanNay}</th>
                  <th className="py-1.5 pr-2 font-medium">Cùng kỳ {nhanTruoc}</th>
                  <th className="py-1.5 font-medium">±</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {s.nguon.map((x) => {
                  const d = thayDoi(x.doanhThu, x.doanhThuTruoc);
                  return (
                    <tr key={x.nguon} className="border-b last:border-0 text-right">
                      <td className="py-1.5 pr-2 text-left">{x.nguon}</td>
                      <td className="py-1.5 pr-2 font-medium">
                        {formatMoney(x.doanhThu)} <span className="text-muted-foreground block text-[11px]">{x.soDon} đơn</span>
                      </td>
                      <td className="text-muted-foreground py-1.5 pr-2">
                        {formatMoney(x.doanhThuTruoc)} <span className="block text-[11px]">{x.soDonTruoc} đơn</span>
                      </td>
                      <td className={cn("py-1.5 text-xs font-semibold", d == null ? "text-muted-foreground" : d >= 5 ? "text-emerald-600" : d <= -5 ? "text-rose-600" : "")}>
                        {d == null ? "mới" : `${d > 0 ? "+" : ""}${d}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        {(
          [
            ["Sản phẩm tăng mạnh", s.spTang],
            ["Sản phẩm giảm mạnh", s.spGiam],
          ] as const
        ).map(([tieuDe, ds]) => (
          <section key={tieuDe} className="hc-panel p-3">
            <h2 className="font-heading mb-2 text-sm font-semibold">{tieuDe}</h2>
            {ds.length === 0 ? (
              <p className="text-muted-foreground text-sm">Không có.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-muted-foreground text-xs">
                  <tr className="border-b text-right">
                    <th className="py-1.5 pr-2 text-left font-medium">Sản phẩm</th>
                    <th className="py-1.5 pr-2 font-medium">{nhanNay}</th>
                    <th className="py-1.5 pr-2 font-medium">Cùng kỳ {nhanTruoc}</th>
                    <th className="py-1.5 font-medium">Chênh</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {ds.map((x) => (
                    <tr key={x.ten} className="border-b last:border-0 text-right">
                      <td className="py-1.5 pr-2 text-left">
                        {x.ten} <span className="text-muted-foreground text-[11px]">· {x.soLuong} sp</span>
                      </td>
                      <td className="py-1.5 pr-2">{formatMoney(x.nay)}</td>
                      <td className="text-muted-foreground py-1.5 pr-2">{formatMoney(x.truoc)}</td>
                      <td className={cn("py-1.5 text-xs font-semibold", x.nay >= x.truoc ? "text-emerald-600" : "text-rose-600")}>
                        {x.nay >= x.truoc ? "+" : "−"}
                        {formatMoneyCompact(Math.abs(x.nay - x.truoc))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        ))}
      </div>

      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 text-sm font-semibold">Tồn kho</h2>
        {!s.kho.nay ? (
          <p className="text-muted-foreground text-sm">Job chưa có kho Nhanh.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground text-xs">
                <tr className="border-b text-right">
                  <th className="py-1.5 pr-2 text-left font-medium">Chỉ số kho</th>
                  <th className="py-1.5 pr-2 font-medium">Hiện tại</th>
                  <th className="py-1.5 font-medium">Cuối {nhanTruoc}</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {(
                  [
                    ["Tổng tồn (sản phẩm)", s.kho.nay.tongTon, s.kho.truoc?.tongTon, false],
                    ["Có thể bán", s.kho.nay.tongCoTheBan, s.kho.truoc?.tongCoTheBan, false],
                    ...(s.xemGiaVon ? ([["Giá trị tồn (giá vốn)", s.kho.nay.giaTriTon, s.kho.truoc?.giaTriTon, true]] as const) : []),
                    ["Số mã hết hàng", s.kho.nay.soMaHet, s.kho.truoc?.soMaHet, false],
                    ["Số mã sắp hết (< 10)", s.kho.nay.soMaSapHet, s.kho.truoc?.soMaSapHet, false],
                  ] as const
                ).map(([ten, nay, truoc, tien]) => (
                  <tr key={ten} className="border-b last:border-0 text-right">
                    <td className="py-1.5 pr-2 text-left">{ten}</td>
                    <td className="py-1.5 pr-2 font-medium">{tien ? formatMoney(nay) : nay.toLocaleString("vi-VN")}</td>
                    <td className="text-muted-foreground py-1.5">{truoc == null ? "—" : tien ? formatMoney(truoc) : truoc.toLocaleString("vi-VN")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!s.kho.truoc && (
          <p className="text-muted-foreground mt-2 text-xs">
            Chưa có số tồn cuối {nhanTruoc}: CRM bắt đầu lưu ảnh tồn kho mỗi ngày từ 28/10/2026 — từ tháng 11 sẽ so được tồn kho
            với tháng trước.
          </p>
        )}
      </section>
    </div>
  );
}
