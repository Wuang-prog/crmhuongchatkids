import Link from "next/link";
import { ArrowRightLeft, BadgeDollarSign, Globe, PackageCheck, TrendingUp, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { baoCaoUpsaleWeb, nhanVienUpsale, type DongUpsaleWeb } from "@/lib/upsale-web";
import { formatDateTime, formatMoney, resolvePeriod } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { PeriodFilter } from "@/components/period-filter";
import { StatTile } from "@/components/stat-tile";
import { EmptyState } from "@/components/empty-state";
import { NutInXuat } from "@/components/nut-in-xuat";
import { cn } from "@/lib/utils";
import { GanUpsale } from "./gan-upsale";

export const metadata = { title: "Upsale website · Hương Chất Kids - CRM" };

type Loc = "tat_ca" | "co_chenh" | "da_gan" | "chua_gan" | "giam";
const LOC: Loc[] = ["tat_ca", "co_chenh", "da_gan", "chua_gan", "giam"];
const NGUONG = 1000;
const coChenh = (d: DongUpsaleWeb) => (d.chenh ?? 0) > NGUONG;

/**
 * UPSALE WEBSITE (16/11/2026 — chủ: "tạo 1 tab upsale website hiển thị đầy đủ thông tin đơn web upsale, sản phẩm sau khi upsale, số tiền
 * chênh lệch để kế toán đối chiếu đơn web gốc và đơn sau khi upsale đi trên Nhanh, tách bạch doanh thu 2 nguồn. Admin tự gán doanh thu
 * upsale cho nhân viên CSKH, Resale"). Số ở lib/upsale-web.ts.
 */
export default async function UpsaleWebPage({ searchParams }: { searchParams: Promise<{ loc?: string; period?: string; from?: string; to?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "ke_toan"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const loc: Loc = LOC.includes(sp.loc as Loc) ? (sp.loc as Loc) : "tat_ca";
  const ky = resolvePeriod(sp.period ?? "month", sp.from, sp.to);
  const laAdmin = user.role === "admin";
  const [tatCa, nhanVien] = await Promise.all([baoCaoUpsaleWeb(project.id, ky.from, ky.to), laAdmin ? nhanVienUpsale(project.id) : Promise.resolve([])]);

  const conHieuLuc = tatCa.filter((d) => !d.huyHoan);
  const theoLoc: Record<Loc, DongUpsaleWeb[]> = {
    tat_ca: tatCa,
    co_chenh: tatCa.filter(coChenh),
    da_gan: tatCa.filter((d) => d.upsale > 0),
    chua_gan: tatCa.filter((d) => coChenh(d) && d.upsale === 0 && !d.huyHoan),
    giam: tatCa.filter((d) => (d.chenh ?? 0) < -NGUONG),
  };
  const hien = theoLoc[loc];
  const tong = conHieuLuc.reduce(
    (t, d) => ({
      web: t.web + (d.web.tienHang ?? 0),
      nhanh: t.nhanh + d.don.tienHang,
      chenh: t.chenh + (d.chenh ?? 0),
      up: t.up + d.upsale,
    }),
    { web: 0, nhanh: 0, chenh: 0, up: 0 },
  );
  const theoNguoi = [...conHieuLuc.filter((d) => d.upsale > 0).reduce((m, d) => {
    const k = d.nguoiUpsale ?? "(không rõ)";
    const x = m.get(k) ?? { ten: k, soDon: 0, tien: 0, daGiao: 0 };
    x.soDon++;
    x.tien += d.upsale;
    if (d.don.trangThai === "da_giao") x.daGiao += d.upsale;
    m.set(k, x);
    return m;
  }, new Map<string, { ten: string; soDon: number; tien: number; daGiao: number }>()).values()].sort((a, b) => b.tien - a.tien);

  const giuKy = { ...(sp.period ? { period: sp.period } : {}), ...(sp.from ? { from: sp.from } : {}), ...(sp.to ? { to: sp.to } : {}) };
  const href = (l: Loc) => `/upsale-web?${new URLSearchParams({ ...giuKy, ...(l !== "tat_ca" ? { loc: l } : {}) })}`;
  const excel = `/api/export/upsale-web?${new URLSearchParams({ project: String(project.id), ...giuKy, ...(loc !== "tat_ca" ? { loc } : {}) })}`;
  const NHAN: Record<Loc, string> = {
    tat_ca: "Tất cả đơn web đã lên Nhanh",
    co_chenh: "Đơn Nhanh cao hơn đơn web",
    da_gan: "Đã có upsale",
    chua_gan: "Cao hơn web, chưa gán upsale",
    giam: "Đơn Nhanh thấp hơn đơn web",
  };

  return (
    <div className="space-y-3">
      <PageHeader
        icon={ArrowRightLeft}
        title="Upsale website"
        description={`${project.name} · đối chiếu đơn khách đặt trên web với đơn đi trên Nhanh sau khi gọi xác minh / upsale — tách doanh thu nguồn Web và Upsale`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PeriodFilter period={ky.key} from={sp.from} to={sp.to} giuThem={{ loc: loc !== "tat_ca" ? loc : undefined }} />
            <NutInXuat excel={hien.length ? excel : undefined} />
          </div>
        }
      />

      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-5 print:hidden">
        <StatTile icon={Globe} label="Đơn web đã lên Nhanh" count={conHieuLuc.length} sub={`${tatCa.length - conHieuLuc.length} đơn huỷ / hoàn (không tính)`} />
        <StatTile icon={Wallet} label="Tiền hàng đơn web gốc" value={formatMoney(tong.web)} sub="khách đặt trên web, sau giảm" />
        <StatTile icon={PackageCheck} label="Tiền hàng trên Nhanh" value={formatMoney(tong.nhanh)} sub={`chênh ${tong.chenh >= 0 ? "+" : ""}${formatMoney(tong.chenh)}`} />
        <StatTile icon={TrendingUp} tone="amber" accent label="Doanh thu Upsale" value={formatMoney(tong.up)} sub={`${theoLoc.da_gan.filter((d) => !d.huyHoan).length} đơn · ${theoLoc.chua_gan.length} đơn cao hơn web chưa gán`} />
        <StatTile icon={BadgeDollarSign} tone="green" label="Doanh thu nguồn Web" value={formatMoney(tong.nhanh - tong.up)} sub="tiền hàng Nhanh − upsale" />
      </div>

      {theoNguoi.length > 0 && (
        <section className="hc-panel p-3 print:hidden">
          <h2 className="font-heading mb-2 text-sm">Upsale theo nhân viên</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            {theoNguoi.map((x) => (
              <span key={x.ten} className="bg-muted/60 rounded-md px-2.5 py-1">
                {x.ten}: <b className="tabular-nums">{formatMoney(x.tien)}</b>
                <span className="text-muted-foreground text-xs"> · {x.soDon} đơn · đã giao {formatMoney(x.daGiao)}</span>
              </span>
            ))}
          </div>
        </section>
      )}

      <div className="hc-panel flex flex-wrap items-center gap-1.5 p-2 print:hidden">
        {LOC.map((l) => (
          <Link
            key={l}
            href={href(l)}
            aria-current={loc === l ? "true" : undefined}
            className={cn(
              "rounded-md border px-2.5 py-1 text-xs font-medium",
              l === "chua_gan" && theoLoc.chua_gan.length > 0 && "border-amber-500/50",
              loc === l ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50",
            )}
          >
            {NHAN[l]} ({theoLoc[l].length})
          </Link>
        ))}
      </div>

      <section className="hc-panel hc-vung-in space-y-2 p-3">
        <header className="text-center">
          <h2 className="font-heading text-base font-bold tracking-wide uppercase">Đối chiếu đơn web – đơn Nhanh</h2>
          <p className="text-muted-foreground text-xs italic">
            {project.name} · {ky.label} (theo ngày khách đặt web) · {NHAN[loc]}
          </p>
        </header>
        {hien.length === 0 ? (
          <EmptyState icon={ArrowRightLeft} title="Không có đơn" description="Không có đơn web nào khớp mục này trong kỳ." />
        ) : (
          <div className="max-h-[75vh] overflow-auto rounded-md border">
            <table className="w-full min-w-[1100px] border-collapse text-sm tabular-nums">
              <thead className="bg-muted sticky top-0 z-10 text-xs">
                <tr className="[&>th]:border [&>th]:px-2 [&>th]:py-1.5 [&>th]:text-left [&>th]:font-semibold">
                  <th>Đơn web gốc</th>
                  <th>Đơn trên Nhanh (sau upsale)</th>
                  <th className="text-right!">Chênh lệch</th>
                  <th className="text-right!">Upsale</th>
                  <th className="text-right!">Nguồn Web</th>
                  {laAdmin && <th className="print:hidden" />}
                </tr>
              </thead>
              <tbody>
                {hien.map((d) => (
                  <tr key={d.don.id} className={cn("align-top [&>td]:border [&>td]:px-2 [&>td]:py-1.5", d.huyHoan && "opacity-60")}>
                    <td className="w-[30%]">
                      <p className="font-mono text-xs font-semibold">{d.web.ma || "—"}</p>
                      <p>
                        {user.role === "ke_toan" ? (
                          d.web.ten
                        ) : (
                          <Link href={`/khach-hang/${d.web.hoSoId}`} className="hover:underline">
                            {d.web.ten}
                          </Link>
                        )}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        Đặt {formatDateTime(d.web.luc)}
                        {d.web.maDoiTac ? ` · CTV ${d.web.maDoiTac}` : ""}
                      </p>
                      <ul className="mt-1 space-y-0.5 text-xs">
                        {d.web.sanPham.map((p, i) => (
                          <li key={i} className="flex justify-between gap-2">
                            <span>
                              {p.ten} × {p.sl}
                            </span>
                            <span>{p.gia ? formatMoney(p.gia * p.sl) : ""}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-0.5 border-t pt-0.5 text-xs font-semibold">
                        Tiền hàng web: {d.web.tienHang == null ? "—" : formatMoney(d.web.tienHang)}
                      </p>
                    </td>
                    <td className="w-[34%]">
                      <p className="text-xs">
                        <Link href={`/tinh-trang-don/${d.don.id}`} className="text-primary font-mono font-semibold hover:underline">
                          #{d.don.ma}
                        </Link>{" "}
                        · {d.don.tenTrangThai}
                        {d.huyHoan ? " (không tính)" : ""}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        Lên {formatDateTime(d.don.luc)}
                        {d.don.nguoiLen ? ` · ${d.don.nguoiLen}` : " · lên trên Nhanh"}
                      </p>
                      <ul className="mt-1 space-y-0.5 text-xs">
                        {d.don.dong.map((p, i) => (
                          <li key={i} className={cn("flex justify-between gap-2", p.upsale && "text-violet-700 dark:text-violet-300")}>
                            <span>
                              {p.upsale && <span className="mr-1 rounded bg-violet-500/15 px-1 text-[10px] font-semibold">UPSALE</span>}
                              {p.ten} × {p.sl}
                            </span>
                            <span>{formatMoney(p.thanhTien)}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-0.5 border-t pt-0.5 text-xs font-semibold">Tiền hàng Nhanh: {formatMoney(d.don.tienHang)}</p>
                    </td>
                    <td className={cn("text-right font-medium", (d.chenh ?? 0) > NGUONG && "text-emerald-700 dark:text-emerald-300", (d.chenh ?? 0) < -NGUONG && "text-destructive")}>
                      {d.chenh == null ? "—" : `${d.chenh > 0 ? "+" : ""}${formatMoney(d.chenh)}`}
                    </td>
                    <td className="text-right">
                      {d.upsale > 0 ? (
                        <>
                          <p className="font-semibold text-violet-700 dark:text-violet-300">{formatMoney(d.upsale)}</p>
                          <p className="text-muted-foreground text-xs">{d.nguoiUpsale ?? "—"}</p>
                          {d.ganTay && <p className="text-muted-foreground text-[11px]">admin gán · {d.ganTay.boi ?? ""}</p>}
                        </>
                      ) : coChenh(d) && !d.huyHoan ? (
                        <span className="text-xs text-amber-700 dark:text-amber-300">chưa gán</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="text-right">{formatMoney(d.don.tienHang - d.upsale)}</td>
                    {laAdmin && (
                      <td className="print:hidden">
                        <GanUpsale
                          orderId={d.don.id}
                          ma={d.don.ma}
                          tienHang={d.don.tienHang}
                          goiY={Math.max(0, d.chenh ?? 0)}
                          hienTai={{ nguoiId: d.nguoiUpsaleId, soTien: d.upsale }}
                          nhanVien={nhanVien}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-muted-foreground text-xs print:hidden">
          Mỗi đơn web ghép với đơn Nhanh đầu tiên cùng SĐT lên sau lúc đặt. Chênh lệch = tiền hàng Nhanh − tiền hàng web (đều sau giảm, không gồm
          ship). Upsale do sale đánh dấu dòng lúc lên đơn, hoặc admin gán ở đây; nguồn Web = tiền hàng Nhanh − upsale. Đơn huỷ / hoàn không tính.
        </p>
      </section>
    </div>
  );
}
