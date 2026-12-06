import Link from "next/link";
import { Download, PackageSearch, Users } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { danhMucSpJob, khachDaMuaSp, laXemTatCa } from "@/lib/khach-theo-sp";
import { chuoiBoLoc, docBoLoc, LUA_CHON_KY, LUA_CHON_LAU } from "@/lib/khach-theo-sp-thuan";
import { formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { NoProject } from "@/components/no-project";
import { HienThem, docSoHien } from "@/components/hien-them";
import { CallButton } from "@/components/call-button";
import { NutZalo } from "@/components/nut-zalo";
import { GhiChuNhanh } from "@/components/ghi-chu-nhanh";
import { cn } from "@/lib/utils";
import { ChonSanPham } from "./chon-san-pham";
import { NutFacebookKhach } from "./nut-facebook";
import { duoi9, hoiThoaiFbDaNoi } from "@/lib/khach-facebook";

export const metadata = { title: "Khách theo sản phẩm · Hương Chất Kids - CRM" };

const ngay = (iso: string) => new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" });
const soNgay = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));

const chip = (on: boolean) =>
  cn(
    "inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium pointer-coarse:min-h-9",
    on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted",
  );

/**
 * KHÁCH ĐÃ MUA SẢN PHẨM (30/10/2026 — chủ: "đánh tên sản phẩm bất kì và hiện ra hết tất cả các khách hàng đã
 * mua sản phẩm này"). Vào từ nhóm "Sản phẩm" ở ô tìm trên cùng. Lọc: thời gian mua, lâu chưa quay lại, đã mua A
 * nhưng chưa mua B, gồm đơn đang xử lý. Admin / QL: cả job; nhân viên: khách mình phụ trách. lib/khach-theo-sp.ts.
 */
export default async function KhachTheoSanPhamPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale", "resale", "cskh", "sale_page"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const b = docBoLoc(sp);
  const soHien = docSoHien(sp.n);
  const tatCa = laXemTatCa(user);
  const [danhMuc, ds] = await Promise.all([danhMucSpJob(project.id), khachDaMuaSp(project.id, b, { tatCa, user })]);
  const qs = (them: Record<string, string> = {}) => `/khach-theo-san-pham?${chuoiBoLoc(b, them)}`;
  const hrefVoi = Object.fromEntries(new URLSearchParams(chuoiBoLoc(b)));
  const tongSl = ds.reduce((t, x) => t + x.soLuong, 0);
  // Nút Facebook: hội thoại đã nối hồ sơ cùng SĐT, chỉ cho các dòng đang hiện (lib/khach-facebook.ts).
  const hien = ds.slice(0, soHien);
  const fbDaNoi = await hoiThoaiFbDaNoi(project.id, hien.map((k) => duoi9(k.sdt)).filter((d): d is string => Boolean(d)));

  return (
    <div className="space-y-3">
      <PageHeader
        icon={PackageSearch}
        title="Khách theo sản phẩm"
        description={`${project.name} · khách đã mua sản phẩm (đơn Nhanh, gộp theo SĐT)${tatCa ? "" : " · chỉ khách bạn phụ trách"}`}
        actions={
          ds.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              <a
                href={`/api/export/khach-theo-sp?${new URLSearchParams({ ...hrefVoi, project: String(project.id) })}`}
                className="border-border bg-card hover:bg-muted inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium pointer-coarse:min-h-11"
              >
                <Download className="size-4" aria-hidden /> Xuất Excel
              </a>
              {(user.role === "admin" || user.role === "ql") && (
                <a
                  href={`/api/export/khach-theo-sp?${new URLSearchParams({ ...hrefVoi, project: String(project.id), meta: "1" })}`}
                  title="Tệp SĐT cho Meta Ads Manager → Đối tượng tuỳ chỉnh → Danh sách khách hàng (Meta tự khớp, không cho biết là ai)"
                  className="border-border bg-card hover:bg-muted inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium pointer-coarse:min-h-11"
                >
                  <Download className="size-4" aria-hidden /> Tệp quảng cáo Meta
                </a>
              )}
            </div>
          ) : null
        }
      />

      <section className="hc-panel space-y-2.5 p-3">
        <ChonSanPham khoa="sp" nhan="Đã mua:" chon={b.sp} danhMuc={danhMuc} hrefVoi={hrefVoi} />
        {b.sp.length > 0 && (
          <>
            <ChonSanPham khoa="tru" nhan="Nhưng CHƯA mua:" chon={b.tru} danhMuc={danhMuc} hrefVoi={hrefVoi} tone="muted" />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground w-full text-xs font-medium sm:w-auto">Mua trong:</span>
              <Link href={qs({ ky: "", n: "" })} className={chip(!b.ky)}>Mọi lúc</Link>
              {LUA_CHON_KY.map((k) => (
                <Link key={k} href={qs({ ky: String(k), n: "" })} className={chip(b.ky === k)}>
                  {k === 365 ? "1 năm" : `${k} ngày`}
                </Link>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground w-full text-xs font-medium sm:w-auto">Lâu chưa mua lại:</span>
              <Link href={qs({ lau: "", n: "" })} className={chip(!b.lau)}>Không lọc</Link>
              {LUA_CHON_LAU.map((k) => (
                <Link key={k} href={qs({ lau: String(k), n: "" })} className={chip(b.lau === k)}>
                  ≥ {k} ngày
                </Link>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground w-full text-xs font-medium sm:w-auto">Đơn:</span>
              <Link href={`/khach-theo-san-pham?${chuoiBoLoc({ ...b, dangXuLy: false })}`} className={chip(!b.dangXuLy)}>Đã giao</Link>
              <Link href={`/khach-theo-san-pham?${chuoiBoLoc({ ...b, dangXuLy: true })}`} className={chip(b.dangXuLy)}>Gồm đang xử lý</Link>
              <span className="text-muted-foreground ml-2 text-xs font-medium">Xếp:</span>
              {(
                [
                  ["gan", "Mua gần nhất"],
                  ["nhieu", "Mua nhiều nhất"],
                  ["lau", "Lâu chưa quay lại"],
                ] as const
              ).map(([k, t]) => (
                <Link key={k} href={`/khach-theo-san-pham?${chuoiBoLoc({ ...b, xep: k })}`} className={chip(b.xep === k)}>
                  {t}
                </Link>
              ))}
            </div>
          </>
        )}
      </section>

      {b.sp.length === 0 ? (
        <EmptyState icon={PackageSearch} title="Chọn sản phẩm" description="Gõ tên sản phẩm ở ô tìm trên cùng, hoặc bấm “Chọn sản phẩm” ở trên." />
      ) : ds.length === 0 ? (
        <EmptyState icon={Users} title="Không có khách nào" description={tatCa ? "Đổi bộ lọc hoặc sản phẩm." : "Không có khách bạn phụ trách khớp bộ lọc."} />
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            <b className="text-foreground tabular-nums">{ds.length.toLocaleString("vi-VN")}</b> khách ·{" "}
            <span className="tabular-nums">{tongSl.toLocaleString("vi-VN")}</span> sản phẩm đã mua
            {ds.length >= 5000 ? " (hiện tối đa 5.000 khách — thu hẹp bộ lọc)" : ""}
          </p>
          <ul className="hc-panel divide-y">
            {hien.map((k) => (
              <li key={k.leadId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 md:flex-nowrap">
                <div className="min-w-0 flex-1 basis-full md:basis-auto">
                  <Link href={`/lead/${k.leadId}`} className="font-medium hover:underline">
                    {k.ten}
                  </Link>
                  <p className="text-muted-foreground flex flex-wrap gap-x-2 text-xs">
                    {k.sdt && <span className="tabular-nums">{k.sdt}</span>}
                    {(k.nguoiGoi || k.nguoiCham) && (
                      <span>
                        · {[k.nguoiGoi && `gọi: ${k.nguoiGoi}`, k.nguoiCham && `chăm: ${k.nguoiCham}`].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </p>
                </div>
                <dl className="grid basis-full grid-cols-4 gap-2 text-xs tabular-nums md:w-[30rem] md:flex-none md:basis-auto">
                  <div>
                    <dt className="text-muted-foreground">Lần mua</dt>
                    <dd className="font-semibold">{k.soLan}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Số lượng</dt>
                    <dd className="font-semibold">{k.soLuong.toLocaleString("vi-VN")}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Gần nhất</dt>
                    <dd className={cn("font-semibold", soNgay(k.ganNhat) >= 60 && "text-amber-600")}>
                      {ngay(k.ganNhat)}
                      <span className="text-muted-foreground block font-normal">{soNgay(k.ganNhat)} ngày trước</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Tổng đã mua</dt>
                    <dd className="font-semibold">{k.tongMua ? formatMoney(k.tongMua) : "—"}</dd>
                  </div>
                </dl>
                <div className="ml-auto flex shrink-0 items-center gap-1.5">
                  {k.sdt && <CallButton leadId={k.leadId} phone={k.sdt} size="icon" className="size-9 rounded-full pointer-coarse:size-11" />}
                  {k.sdt && <NutZalo phone={k.sdt} />}
                  {duoi9(k.sdt) && <NutFacebookKhach leadId={k.leadId} daNoi={fbDaNoi.has(duoi9(k.sdt)!)} />}
                  <GhiChuNhanh leadId={k.leadId} iconOnly className="size-9 rounded-full pointer-coarse:size-11" />
                </div>
              </li>
            ))}
          </ul>
          <HienThem dangHien={soHien} tong={ds.length} href={(n) => qs({ n: String(n) })} />
        </>
      )}
    </div>
  );
}
