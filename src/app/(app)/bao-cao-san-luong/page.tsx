import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, BarChart3, Boxes, CalendarRange, Gift, Package, Search } from "lucide-react";
import { bamCot, docSapXep, sapXepDong, SAP_XEP_MAC_DINH, type KhoaSapXep } from "@/lib/san-luong-sap-xep";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { sanLuongTheoThang, type NguonSanLuong } from "@/lib/san-luong-thang";
import { formatMoney, vnDateString } from "@/lib/format";
import { boDau } from "@/lib/ai/hoi-ai-thuan";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { StatTile } from "@/components/stat-tile";
import { EmptyState } from "@/components/empty-state";
import { NutInXuat } from "@/components/nut-in-xuat";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = { title: "Sản lượng theo tháng · Hương Chất Kids - CRM" };

const NGUON: { k: NguonSanLuong; nhan: string }[] = [
  { k: "tat_ca", nhan: "Tất cả" },
  { k: "doi_ban", nhan: "Đội bán (đơn Nhanh)" },
  { k: "shopee", nhan: "Shopee" },
];
const so = (n: number) => (n ? Math.round(n).toLocaleString("vi-VN") : "");
const gon = (n: number) => (n >= 1e9 ? `${(n / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} tỷ` : n >= 1e6 ? `${(n / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}tr` : so(n));

/**
 * BÁO CÁO SẢN LƯỢNG THEO THÁNG (17/11/2026 — chủ: "thêm cho tôi phần báo cáo sản lượng theo tháng"). Mỗi sản phẩm × 12 tháng của năm,
 * lọc nguồn (đội bán / Shopee), tìm mã / tên, xem số lượng hoặc doanh thu (tiền chỉ admin / QL / kế toán), Excel. Số ở lib/san-luong-thang.ts.
 */
export default async function BaoCaoSanLuongPage({ searchParams }: { searchParams: Promise<{ nam?: string; nguon?: string; xem?: string; q?: string; sx?: string; chieu?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "ke_toan", "kho"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const homNay = vnDateString();
  const namNay = Number(homNay.slice(0, 4));
  const thangNay = Number(homNay.slice(5, 7));
  const nam = /^\d{4}$/.test(sp.nam ?? "") && Number(sp.nam) >= 2024 && Number(sp.nam) <= namNay ? Number(sp.nam) : namNay;
  const nguon: NguonSanLuong = NGUON.some((x) => x.k === sp.nguon) ? (sp.nguon as NguonSanLuong) : "tat_ca";
  const coTien = user.role !== "kho";
  const xemTien = coTien && sp.xem === "tien";
  const q = (sp.q ?? "").trim();

  const bc = await sanLuongTheoThang(project.id, nam, nguon, user);
  const tim = boDau(q.toLowerCase());
  // Sắp xếp (17/11/2026): bấm tiêu đề cột — lib/san-luong-sap-xep.ts.
  const sx = docSapXep(sp.sx, sp.chieu);
  const laMacDinh = sx.khoa === SAP_XEP_MAC_DINH.khoa && sx.tang === SAP_XEP_MAC_DINH.tang;
  const dong = sapXepDong(tim ? bc.dong.filter((d) => boDau(`${d.maHang ?? ""} ${d.ten}`.toLowerCase()).includes(tim)) : bc.dong, sx, xemTien);
  const cot = (d: { sl: number[]; tien: number[] }) => (xemTien ? d.tien : d.sl);
  const tongThang = Array.from({ length: 12 }, (_, i) => dong.reduce((s, d) => s + cot(d)[i], 0));
  const tongNam = tongThang.reduce((a, b) => a + b, 0);
  const tongSlNam = bc.tongSl.reduce((a, b) => a + b, 0);
  const soThangCo = nam === namNay ? thangNay : 12;
  const iMax = bc.tongSl.slice(0, soThangCo).reduce((m, v, i, a) => (v > a[m] ? i : m), 0);
  const maxCot = Math.max(1, ...tongThang);

  const giu = {
    ...(nam !== namNay ? { nam: String(nam) } : {}),
    ...(nguon !== "tat_ca" ? { nguon } : {}),
    ...(xemTien ? { xem: "tien" } : {}),
    ...(q ? { q } : {}),
    ...(laMacDinh ? {} : { sx: sx.khoa, chieu: sx.tang ? "tang" : "giam" }),
  };
  const href = (doi: Record<string, string | undefined>) => {
    const p = { ...giu, ...doi };
    return `/bao-cao-san-luong?${new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => Boolean(e[1])))}`;
  };
  const excel = `/api/export/san-luong?${new URLSearchParams({ project: String(project.id), nam: String(nam), nguon, ...(xemTien ? { xem: "tien" } : {}), ...(q ? { q } : {}), sx: sx.khoa, chieu: sx.tang ? "tang" : "giam" })}`;
  // Tiêu đề cột bấm được: đang xếp cột này thì đảo chiều.
  const hrefCot = (k: KhoaSapXep) => {
    const m = bamCot(sx, k);
    const mac = m.khoa === SAP_XEP_MAC_DINH.khoa && m.tang === SAP_XEP_MAC_DINH.tang;
    return href({ sx: mac ? undefined : m.khoa, chieu: mac ? undefined : m.tang ? "tang" : "giam" });
  };
  const cotProps = (k: KhoaSapXep) => ({ href: hrefCot(k), dang: sx.khoa === k, tang: sx.tang });
  const chip = (on: boolean) => cn("rounded-md border px-2.5 py-1 text-xs font-medium", on ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50");

  return (
    <div className="space-y-3">
      <PageHeader
        icon={BarChart3}
        title="Sản lượng theo tháng"
        description={`${project.name} · số sản phẩm bán ra từng tháng năm ${nam} (đơn tính doanh thu, trừ huỷ / hoàn; quà tặng 0đ đếm riêng)`}
        actions={<NutInXuat excel={excel} />}
      />

      <div className="hc-panel flex flex-wrap items-center gap-1.5 p-2 print:hidden">
        <CalendarRange className="text-muted-foreground size-4" />
        {Array.from({ length: Math.min(3, namNay - 2024 + 1) }, (_, i) => namNay - i).map((n) => (
          <Link prefetch={false} key={n} href={href({ nam: n === namNay ? undefined : String(n) })} className={chip(n === nam)}>
            {n}
          </Link>
        ))}
        <span className="bg-border mx-1 h-5 w-px" />
        {NGUON.filter((x) => x.k !== "shopee" || bc.coShopee).map((x) => (
          <Link prefetch={false} key={x.k} href={href({ nguon: x.k === "tat_ca" ? undefined : x.k })} className={chip(x.k === nguon)}>
            {x.nhan}
          </Link>
        ))}
        {coTien && (
          <>
            <span className="bg-border mx-1 h-5 w-px" />
            <Link prefetch={false} href={href({ xem: undefined })} className={chip(!xemTien)}>
              Số lượng
            </Link>
            <Link prefetch={false} href={href({ xem: "tien" })} className={chip(xemTien)}>
              Doanh thu
            </Link>
          </>
        )}
        <form method="GET" className="ml-auto flex items-center gap-1.5">
          {Object.entries(giu)
            .filter(([k]) => k !== "q")
            .map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
          <Input name="q" defaultValue={q} placeholder="Tìm mã / tên hàng" className="h-8 w-48 text-xs pointer-coarse:h-10" />
          <Button type="submit" size="sm" variant="outline" className="h-8 pointer-coarse:h-10">
            <Search className="size-3.5" />
          </Button>
        </form>
      </div>

      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-4 print:hidden">
        <StatTile icon={Boxes} tone="primary" accent label={`Sản lượng năm ${nam}`} count={tongSlNam} sub={coTien ? `doanh thu ${gon(bc.tongTien.reduce((a, b) => a + b, 0))}` : "sản phẩm bán ra"} />
        <StatTile icon={BarChart3} label="Tháng cao nhất" value={tongSlNam ? `Tháng ${iMax + 1}` : "—"} sub={tongSlNam ? `${so(bc.tongSl[iMax])} sản phẩm` : ""} />
        <StatTile
          icon={CalendarRange}
          label={nam === namNay ? `Tháng ${thangNay} (đang chạy)` : "TB / tháng"}
          value={nam === namNay ? so(bc.tongSl[thangNay - 1]) || "0" : so(tongSlNam / 12) || "0"}
          sub={nam === namNay && thangNay > 1 ? `tháng ${thangNay - 1}: ${so(bc.tongSl[thangNay - 2]) || "0"}` : ""}
        />
        <StatTile icon={Gift} label="Quà tặng (0đ)" count={bc.tongTang} sub={`${bc.dong.length} mã có bán trong năm`} />
      </div>

      <section className="hc-panel hc-vung-in space-y-2 p-3">
        <header className="text-center">
          <h2 className="font-heading text-base font-bold tracking-wide uppercase">Báo cáo sản lượng theo tháng — năm {nam}</h2>
          <p className="text-muted-foreground text-xs italic">
            {project.name} · {NGUON.find((x) => x.k === nguon)?.nhan} · {xemTien ? "doanh thu (đ)" : "số lượng sản phẩm"}
            {q ? ` · tìm "${q}"` : ""}
            {laMacDinh ? "" : ` · xếp theo ${sx.khoa === "ma" ? "mã hàng" : sx.khoa === "ten" ? "tên hàng" : sx.khoa === "nam" ? "cả năm" : sx.khoa === "qua" ? "quà tặng" : `tháng ${sx.khoa.slice(1)}`} ${sx.tang ? "tăng dần" : "giảm dần"}`}
          </p>
        </header>

        {/* Cột tổng từng tháng — nhìn nhanh mùa vụ. */}
        <div className="grid grid-cols-12 items-end gap-1 px-1 print:hidden" aria-hidden>
          {tongThang.map((v, i) => (
            <div key={i} className="flex flex-col items-center gap-0.5">
              <span className="text-muted-foreground text-[10px] tabular-nums">{xemTien ? gon(v) : so(v)}</span>
              <div className={cn("w-full rounded-t", i + 1 === thangNay && nam === namNay ? "bg-primary" : "bg-primary/40")} style={{ height: `${Math.max(2, (v / maxCot) * 64)}px` }} />
              <span className="text-[10px]">T{i + 1}</span>
            </div>
          ))}
        </div>

        {dong.length === 0 ? (
          <EmptyState icon={Package} title="Không có số liệu" description={q ? "Không mã nào khớp từ khoá." : "Năm này chưa có sản phẩm bán ra theo nguồn đang chọn."} />
        ) : (
          <div className="max-h-[70vh] overflow-auto rounded-md border">
            <table className="w-full min-w-[1100px] border-collapse text-xs tabular-nums">
              <thead className="bg-muted sticky top-0 z-10">
                <tr className="[&>th]:border [&>th]:px-1.5 [&>th]:py-1.5 [&>th]:font-semibold">
                  <OTieuDe {...cotProps("ma")} className="text-left">
                    Mã hàng
                  </OTieuDe>
                  <OTieuDe {...cotProps("ten")} className="min-w-[220px] text-left">
                    Tên hàng
                  </OTieuDe>
                  {Array.from({ length: 12 }, (_, i) => (
                    <OTieuDe key={i} {...cotProps(`t${i + 1}`)} className={cn("text-right", i + 1 === thangNay && nam === namNay && "bg-primary/10")}>
                      T{i + 1}
                    </OTieuDe>
                  ))}
                  <OTieuDe {...cotProps("nam")} className="text-right">
                    Cả năm
                  </OTieuDe>
                  {!xemTien && (
                    <OTieuDe {...cotProps("qua")} className="text-right">
                      Tặng
                    </OTieuDe>
                  )}
                </tr>
              </thead>
              <tbody>
                {dong.map((d) => (
                  <tr key={d.id} className="hover:bg-muted/50 [&>td]:border [&>td]:px-1.5 [&>td]:py-1">
                    <td className="font-mono whitespace-nowrap">{d.maHang ?? (d.id.startsWith("ten:") ? "" : `#${d.id}`)}</td>
                    <td>{d.ten}</td>
                    {cot(d).map((v, i) => (
                      <td key={i} className={cn("text-right", i + 1 === thangNay && nam === namNay && "bg-primary/5")}>
                        {xemTien ? gon(v) : so(v)}
                      </td>
                    ))}
                    <td className="text-right font-semibold">{xemTien ? gon(d.tongTien) : so(d.tongSl)}</td>
                    {!xemTien && <td className="text-muted-foreground text-right">{so(d.tang)}</td>}
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-muted sticky bottom-0 font-semibold">
                <tr className="[&>td]:border [&>td]:px-1.5 [&>td]:py-1.5">
                  <td colSpan={2}>Tổng ({dong.length} mã)</td>
                  {tongThang.map((v, i) => (
                    <td key={i} className="text-right">
                      {xemTien ? gon(v) : so(v)}
                    </td>
                  ))}
                  <td className="text-right">{xemTien ? formatMoney(tongNam) : so(tongNam)}</td>
                  {!xemTien && <td className="text-right">{so(dong.reduce((s, d) => s + d.tang, 0))}</td>}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="text-muted-foreground text-xs print:hidden">
          Đội bán: đơn Nhanh lên trong tháng (ngày lên đơn), trừ huỷ / hoàn — cùng cách tính &quot;Sản lượng bán&quot; ở So sánh tháng. Shopee: đơn sàn theo ngày tạo,
          trừ huỷ / hoàn. Dòng 0đ là quà tặng, không cộng vào sản lượng.
        </p>
      </section>
    </div>
  );
}

/**
 * Tiêu đề cột bấm để sắp xếp (17/11/2026). prefetch={false} cho MỌI liên kết trang này: Next tự tải trước mọi link đang hiện →
 * ~20 lần chạy truy vấn sản lượng cả năm cùng lúc, chiếm hết bể kết nối CSDL (5), cú bấm thật xếp hàng sau → chủ báo "không bấm được".
 */
function OTieuDe({ href, dang, tang, children, className }: { href: string; dang: boolean; tang: boolean; children: React.ReactNode; className?: string }) {
  const Icon = !dang ? ArrowUpDown : tang ? ArrowUp : ArrowDown;
  return (
    <th className={className} aria-sort={dang ? (tang ? "ascending" : "descending") : undefined}>
      <Link prefetch={false}
        href={href}
        scroll={false}
        title={dang ? (tang ? "Đang tăng dần — bấm để giảm dần" : "Đang giảm dần — bấm để tăng dần") : "Bấm để sắp xếp"}
        className={cn("inline-flex items-center gap-0.5 hover:underline", dang && "text-primary")}
      >
        {children}
        <Icon className={cn("size-3 shrink-0 print:hidden", !dang && "opacity-40")} />
      </Link>
    </th>
  );
}
