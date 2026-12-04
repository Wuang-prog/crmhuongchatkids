import { Fragment } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Receipt, Truck, User } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { docKy } from "@/lib/ky-loc";
import { chiTietDonDoanhThu, dsDongDoanhThu, type DonDoanhThu } from "@/lib/don-doanh-thu";
import { TEN_NHOM, type NhomNguon } from "@/lib/nhom-nguon-don";
import { SHIPPING_META } from "@/lib/shipping-meta";
import { formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { KyLocForm } from "@/components/ky-loc-form";
import { docSoHien, HienThem } from "@/components/hien-them";
import { cn } from "@/lib/utils";

export const metadata = { title: "Đơn tính doanh thu · Hương Chất Kids - CRM" };

/**
 * ĐƠN TÍNH DOANH THU (04/12/2026 — chủ: "hiện thêm tất cả doanh thu đó ở những đơn nào và chi tiết
 * đơn"). Bấm thẻ doanh số trên Dashboard → danh sách đúng các đơn cộng ra con số đó
 * (lib/don-doanh-thu.ts, cùng luật lib/doanh-thu-nguon.ts). Lọc nhóm (`nhom`) / nguồn Nhanh (`nguon`).
 * Trang nặng → nút lọc dùng <a> (Next bỏ dở chuyển trang cùng route khi RSC lớn).
 */
const NHOM_HOP_LE: NhomNguon[] = ["web", "resale", "cskh", "sale_page", "khac", "shopee"];

const ngay = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });

const MAU_TT: Record<string, string> = {
  cho_xac_nhan: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
  da_xac_nhan: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200",
  dang_giao: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200",
  da_giao: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
  tra_hang: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200",
  huy: "bg-muted text-muted-foreground",
};

export default async function DoanhThuDonPage({
  searchParams,
}: {
  searchParams: Promise<{ ky?: string; v?: string; nhom?: string; nguon?: string; n?: string }>;
}) {
  const user = await requireUser();
  // Cùng người xem được số doanh thu trên Dashboard.
  requireRolePage(user, ["admin", "ql", "ke_toan"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const ky = docKy(sp.ky, sp.v);
  const nhom = NHOM_HOP_LE.includes(sp.nhom as NhomNguon) ? (sp.nhom as NhomNguon) : null;
  const nguon = sp.nguon?.trim() || null;
  const soHien = docSoHien(sp.n);
  const xemSdt = user.role === "admin" || user.role === "ql";

  const tatCa = await dsDongDoanhThu(project.id, ky, user);
  const theoNhom = nhom ? tatCa.filter((d) => d.nhom === nhom) : tatCa;
  const loc = nguon ? theoNhom.filter((d) => d.nguon === nguon) : theoNhom;

  // Gom theo đơn: đơn web có upsale là 2 dòng (Web + Upsale) nhưng là MỘT đơn.
  const theoDon = new Map<number, { tien: number; phan: { nguon: string; tien: number }[] }>();
  for (const d of loc) {
    const x = theoDon.get(d.id) ?? { tien: 0, phan: [] };
    x.tien += d.tien;
    x.phan.push({ nguon: d.nguon, tien: d.tien });
    theoDon.set(d.id, x);
  }
  const ids = [...theoDon.keys()];
  const tong = loc.reduce((t, d) => t + d.tien, 0);
  const chiTiet = await chiTietDonDoanhThu(ids.slice(0, soHien));

  const tongNhom = new Map<NhomNguon, number>();
  for (const d of tatCa) tongNhom.set(d.nhom, (tongNhom.get(d.nhom) ?? 0) + d.tien);
  const tongNguon = new Map<string, number>();
  for (const d of theoNhom) tongNguon.set(d.nguon, (tongNguon.get(d.nguon) ?? 0) + d.tien);

  const url = (p: { nhom?: string | null; nguon?: string | null; n?: number }) => {
    const q = new URLSearchParams({ ky: ky.kieu, v: ky.giaTri });
    if (p.nhom) q.set("nhom", p.nhom);
    if (p.nguon) q.set("nguon", p.nguon);
    if (p.n) q.set("n", String(p.n));
    return `/doanh-thu-don?${q}`;
  };
  const chip = (dang: boolean) =>
    cn(
      "rounded-md border px-2.5 py-1.5 text-xs font-medium pointer-coarse:min-h-11",
      dang ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted/50",
    );

  return (
    <div className="space-y-3">
      <PageHeader
        icon={Receipt}
        title="Đơn tính doanh thu"
        description={`${project.name} · ${ky.nhan} · đơn Nhanh lên trong kỳ, trừ huỷ/hoàn — cùng cách tính với Dashboard`}
      />
      <a href={`/dashboard?ky=${ky.kieu}&v=${encodeURIComponent(ky.giaTri)}`} className="text-muted-foreground inline-flex items-center gap-1 text-xs hover:underline">
        <ArrowLeft className="size-3.5" aria-hidden /> Về Dashboard
      </a>
      <KyLocForm kieu={ky.kieu} giaTri={ky.giaTri} />

      <div className="flex flex-wrap gap-1.5">
        <a href={url({})} className={chip(!nhom)}>
          Tất cả · {formatMoney(tatCa.reduce((t, d) => t + d.tien, 0))}
        </a>
        {NHOM_HOP_LE.filter((n) => n !== "shopee" && tongNhom.has(n)).map((n) => (
          <a key={n} href={url({ nhom: n })} className={chip(nhom === n)}>
            {TEN_NHOM[n]} · {formatMoney(tongNhom.get(n) ?? 0)}
          </a>
        ))}
        <Link href={`/doanh-thu-shopee?ky=${ky.kieu}&v=${encodeURIComponent(ky.giaTri)}`} className={chip(false)}>
          Shopee (trang riêng) →
        </Link>
      </div>
      {nhom && tongNguon.size > 1 && (
        <div className="flex flex-wrap gap-1.5">
          <span className="text-muted-foreground self-center text-xs">Nguồn Nhanh:</span>
          <a href={url({ nhom })} className={chip(!nguon)}>
            Cả nhóm
          </a>
          {[...tongNguon.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([ng, t]) => (
              <a key={ng} href={url({ nhom, nguon: ng })} className={chip(nguon === ng)}>
                {ng} · {formatMoney(t)}
              </a>
            ))}
        </div>
      )}

      <div className="hc-panel flex flex-wrap items-baseline gap-x-4 gap-y-1 border p-3">
        <span className="text-lg font-bold tabular-nums">{formatMoney(tong)}</span>
        <span className="text-muted-foreground text-sm">
          {ids.length.toLocaleString("vi-VN")} đơn
          {nhom ? ` · ${TEN_NHOM[nhom]}` : ""}
          {nguon ? ` · ${nguon}` : ""} · tiền hàng sau chiết khấu, không gồm ship{nhom ? "" : " · chưa gồm Shopee (trang riêng)"}
        </span>
      </div>

      {ids.length === 0 ? (
        <EmptyState icon={Receipt} title="Không có đơn nào" description="Kỳ / nguồn đang chọn chưa có đơn tính doanh thu." />
      ) : (
        <ul className="grid gap-2">
          {ids.slice(0, soHien).map((id) => {
            const d = chiTiet.get(id);
            const g = theoDon.get(id)!;
            return d ? <Don key={id} d={d} tien={g.tien} phan={g.phan} xemSdt={xemSdt} moTrang={user.role !== "ke_toan"} /> : null;
          })}
        </ul>
      )}
      <HienThem dangHien={soHien} tong={ids.length} href={(n) => url({ nhom, nguon, n })} taiLai />
    </div>
  );
}

function Don({
  d,
  tien,
  phan,
  xemSdt,
  moTrang,
}: {
  d: DonDoanhThu;
  tien: number;
  phan: { nguon: string; tien: number }[];
  xemSdt: boolean;
  moTrang: boolean;
}) {
  const tachPhan = phan.length > 1 || Math.round(tien) !== Math.round(d.tienHang);
  return (
    <li>
      <details className="hc-panel group border">
        <summary className="flex cursor-pointer list-none flex-wrap items-start gap-x-3 gap-y-1 p-3 pointer-coarse:min-h-12">
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-sm font-semibold tabular-nums">{ngay(d.luc)}</span>
              {d.ma && <span className="text-muted-foreground font-mono text-xs">#{d.ma}</span>}
              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", MAU_TT[d.trangThai])}>
                {SHIPPING_META[d.trangThai]?.label ?? d.trangThai}
              </span>
            </span>
            <span className="mt-0.5 block text-sm">
              <span className="font-medium">{d.khach}</span>
              <span className="text-muted-foreground"> · {phan.map((p) => p.nguon).join(" + ")}</span>
              {d.nguoiBan && <span className="text-muted-foreground"> · {d.nguoiBan}</span>}
            </span>
            <span className="text-muted-foreground mt-0.5 line-clamp-1 block text-xs group-open:hidden">
              {d.hang.length ? d.hang.map((h) => `${h.ten}${h.soLuong > 1 ? ` ×${h.soLuong}` : ""}`).join(" · ") : "Không có chi tiết sản phẩm"}
            </span>
          </span>
          <span className="text-sm font-bold tabular-nums">{formatMoney(tien)}</span>
        </summary>
        <div className="space-y-2 border-t px-3 py-2.5">
          {d.hang.length > 0 && (
            <table className="w-full text-sm">
              <thead className="text-muted-foreground text-left text-[11px]">
                <tr>
                  <th className="pb-1 font-medium">Sản phẩm</th>
                  <th className="pb-1 text-right font-medium">SL × đơn giá</th>
                  <th className="pb-1 text-right font-medium">Thành tiền</th>
                </tr>
              </thead>
              <tbody className="align-top">
                {d.hang.map((h, i) => (
                  <tr key={i} className="border-border/50 border-t">
                    <td className="py-1.5 pr-2">
                      <span className="block leading-snug">{h.ten}</span>
                      {h.ma && <span className="text-muted-foreground font-mono text-[10px]">{h.ma}</span>}
                    </td>
                    <td className="py-1.5 text-right text-xs whitespace-nowrap tabular-nums">
                      {h.soLuong} × {h.donGia ? formatMoney(h.donGia) : "quà"}
                    </td>
                    <td className="py-1.5 pl-2 text-right whitespace-nowrap tabular-nums">{formatMoney(h.thanhTien)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <dl className="bg-muted/40 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 rounded-md p-2 text-xs tabular-nums">
            {d.chietKhau > 0 && (
              <>
                <dt className="text-muted-foreground">Chiết khấu</dt>
                <dd className="text-right text-rose-600">−{formatMoney(d.chietKhau)}</dd>
              </>
            )}
            <dt className="text-muted-foreground">Tiền hàng</dt>
            <dd className="text-right font-semibold">{formatMoney(d.tienHang)}</dd>
            {tachPhan &&
              phan.map((p) => (
                <Fragment key={p.nguon}>
                  <dt className="text-muted-foreground">↳ tính cho {p.nguon}</dt>
                  <dd className="text-right">{formatMoney(p.tien)}</dd>
                </Fragment>
              ))}
            {d.phiShip > 0 && (
              <>
                <dt className="text-muted-foreground">Phí ship khách trả</dt>
                <dd className="text-right">{formatMoney(d.phiShip)}</dd>
              </>
            )}
            <dt className="text-muted-foreground">COD thu hộ</dt>
            <dd className="text-right font-semibold">{formatMoney(d.cod)}</dd>
          </dl>
          <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {xemSdt && d.sdt && <span className="tabular-nums">{d.sdt}</span>}
            {d.nguoiBan && (
              <span className="inline-flex items-center gap-1">
                <User className="size-3" /> NV bán: {d.nguoiBan}
              </span>
            )}
            {d.nguoiLen && d.nguoiLen !== d.nguoiBan && <span>lên đơn trong CRM: {d.nguoiLen}</span>}
            {d.guiLuc && <span>gửi {ngay(d.guiLuc)}</span>}
            {d.hangVc && (
              <span className="inline-flex items-center gap-1">
                <Truck className="size-3" /> {d.hangVc}
                {d.vanDon ? ` · ${d.vanDon}` : ""}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-3 text-xs font-medium">
            {moTrang && (
              <Link href={`/tinh-trang-don/${d.id}`} className="text-primary hover:underline">
                Hành trình đơn
              </Link>
            )}
            {moTrang && d.leadId && (
              <Link href={`/lead/${d.leadId}`} className="text-primary hover:underline">
                Trang khách
              </Link>
            )}
            {d.theoDoi && (
              <a href={d.theoDoi} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1 hover:underline">
                <ExternalLink className="size-3.5" /> Theo dõi trên Nhanh
              </a>
            )}
          </div>
        </div>
      </details>
    </li>
  );
}
