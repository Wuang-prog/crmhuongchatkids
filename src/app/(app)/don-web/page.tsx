import Link from "next/link";
import { Globe, PackageCheck, PhoneCall, ShoppingCart, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { dsDonWeb, type DongDonWeb } from "@/lib/don-web";
import { tenTrangThaiNhanh } from "@/lib/nhanh-trang-thai";
import { STATUS_META, type LeadStatusValue } from "@/lib/status-meta";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { StatTile } from "@/components/stat-tile";
import { EmptyState } from "@/components/empty-state";
import { cn } from "@/lib/utils";
import { NutZalo } from "@/components/nut-zalo";
import { thongKeDoiTac, vanBanCopyDonWeb } from "@/lib/don-web-thuan";
import { laMaDoiTac } from "@/lib/web-ket-noi";
import { SuaXoaDonWeb } from "./sua-xoa-don-web";
import { NutCopyDon } from "./nut-copy-don";

export const metadata = { title: "Đơn website · Hương Chất Kids - CRM" };

type Loc = "tat_ca" | "chua" | "da_len" | "goi_lai";

const daLen = (d: DongDonWeb) => d.donNhanh.some((x) => x.trangThai !== "huy");
const goiLai = (d: DongDonWeb) => d.loai === "callback";
/** Khách đã bị đánh dấu Bỏ (đơn thử, khách huỷ) — không còn là việc chờ xử lý. */
const daBo = (d: DongDonWeb) => d.trangThaiKhach === "bo";

/**
 * ĐƠN WEBSITE (15/10/2026 — chủ: "kéo phần đơn website ra 1 tab riêng và hiển thị hết các đơn
 * website đổ về"). Mọi đơn huongchatkids.vn gửi về CRM (webhook web-don): chi tiết đơn, người xử
 * lý, đơn Nhanh đã lên + trạng thái Nhanh. lib/don-web.ts.
 */
export default async function DonWebPage({ searchParams }: { searchParams: Promise<{ loc?: string; q?: string; doiTac?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const loc: Loc = sp.loc === "chua" || sp.loc === "da_len" || sp.loc === "goi_lai" ? sp.loc : "tat_ca";
  const q = (sp.q ?? "").trim();
  const doiTac = laMaDoiTac(sp.doiTac) ? sp.doiTac : "";
  const ds = await dsDonWeb(project.id, { q, doiTac });
  // Bảng đối tác luôn tính trên toàn bộ đơn, không theo ô tìm hay bộ lọc đang chọn.
  const tkDoiTac = thongKeDoiTac(q || doiTac ? await dsDonWeb(project.id) : ds);

  const datHang = ds.filter((d) => !goiLai(d));
  const daLenDs = datHang.filter(daLen);
  const chua = datHang.filter((d) => !daLen(d) && !daBo(d));
  const soBo = datHang.filter((d) => !daLen(d) && daBo(d)).length;
  const tongTien = datHang.reduce((t, d) => t + d.tong, 0);
  const hien = loc === "chua" ? chua : loc === "da_len" ? daLenDs : loc === "goi_lai" ? ds.filter(goiLai) : ds;
  const href = (l: Loc) => `/don-web?${new URLSearchParams({ ...(l !== "tat_ca" ? { loc: l } : {}), ...(q ? { q } : {}), ...(doiTac ? { doiTac } : {}) })}`;

  return (
    <div className="space-y-3">
      <PageHeader icon={Globe} title="Đơn website" description={`${project.name} · mọi đơn từ huongchatkids.vn đổ về CRM`} />

      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={ShoppingCart} tone="primary" accent label="Đơn đặt hàng web" count={datHang.length} sub={`${ds.length - datHang.length} khách xin gọi lại`} />
        <StatTile icon={Wallet} tone="green" label="Tổng giá trị đơn web" value={formatMoney(tongTien)} sub="theo tổng web báo" />
        <StatTile icon={PackageCheck} label="Đã lên đơn Nhanh" count={daLenDs.length} sub={datHang.length ? `${Math.round((daLenDs.length / datHang.length) * 100)}% đơn web` : "—"} />
        <StatTile icon={PhoneCall} tone="red" label="Chưa xử lý" count={chua.length} sub={`chưa có đơn Nhanh${soBo ? ` · ${soBo} đơn đã bỏ` : ""}`} />
      </div>

      <form className="hc-panel flex flex-wrap items-center gap-2 p-2" action="/don-web">
        {(
          [
            ["tat_ca", `Tất cả (${ds.length})`],
            ["chua", `Chưa xử lý (${chua.length})`],
            ["da_len", `Đã lên đơn (${daLenDs.length})`],
            ["goi_lai", `Xin gọi lại (${ds.length - datHang.length})`],
          ] as [Loc, string][]
        ).map(([v, n]) => (
          <Link key={v} href={href(v)} className={cn("rounded-md border px-2.5 py-1 text-xs font-medium", loc === v ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50")}>
            {n}
          </Link>
        ))}
        {doiTac && (
          <Link href={`/don-web?${new URLSearchParams({ ...(loc !== "tat_ca" ? { loc } : {}), ...(q ? { q } : {}) })}`} className="border-primary bg-primary/10 text-primary rounded-md border px-2.5 py-1 text-xs font-medium">
            Đối tác: {doiTac} ✕
          </Link>
        )}
        {loc !== "tat_ca" && <input type="hidden" name="loc" value={loc} />}
        {doiTac && <input type="hidden" name="doiTac" value={doiTac} />}
        <input name="q" defaultValue={q} placeholder="Mã HCK / tên / SĐT…" className="border-input bg-card ml-auto h-8 min-w-0 rounded-md border px-2 text-xs" />
      </form>

      {tkDoiTac.length > 0 && (
        <section className="hc-panel space-y-2 p-3">
          <h2 className="font-heading text-sm font-semibold">Đơn theo đối tác</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-muted-foreground text-xs">
                <tr className="[&>th]:px-2 [&>th]:py-1 [&>th]:text-right [&>th:first-child]:text-left">
                  <th>Mã đối tác</th>
                  <th>Số đơn</th>
                  <th>Giá trị web</th>
                  <th>Doanh thu đã giao</th>
                  <th>Chưa lên đơn</th>
                  <th>Đang xử lý</th>
                  <th>Đã giao</th>
                  <th>Hoàn / huỷ</th>
                </tr>
              </thead>
              <tbody>
                {tkDoiTac.map((t) => (
                  <tr key={t.ma} className="border-t tabular-nums [&>td]:px-2 [&>td]:py-1.5 [&>td]:text-right [&>td:first-child]:text-left">
                    <td>
                      <Link href={`/don-web?doiTac=${t.ma}`} className="text-primary font-medium hover:underline">
                        {t.ma}
                      </Link>
                    </td>
                    <td>{t.soDon}</td>
                    <td>{formatMoney(t.giaTriWeb)}</td>
                    <td>{formatMoney(t.doanhThuDaGiao)}</td>
                    <td>{t.chuaLen}</td>
                    <td>{t.dangXuLy}</td>
                    <td>{t.daGiao}</td>
                    <td>{t.hoanHuy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {hien.length === 0 ? (
        <EmptyState icon={Globe} title="Không có đơn" description="Chưa có đơn website nào trong mục này." />
      ) : (
        <ul className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(340px,1fr))]">
          {hien.map((d) => (
            <TheDonWeb key={d.leadId} d={d} laAdmin={user.role === "admin"} />
          ))}
        </ul>
      )}
      <p className="text-muted-foreground text-xs">
        Đơn web về CRM từ 29/09/2026 (khi nối webhook). Đơn trước đó nằm ở Google Sheet cũ của web.
      </p>
    </div>
  );
}

function TheDonWeb({ d, laAdmin }: { d: DongDonWeb; laAdmin: boolean }) {
  // Chi tiết đọc ngược từ nhật ký mà không ra sản phẩm/tổng → hiện nguyên dòng nhật ký.
  const ct = d.chiTiet && (d.chiTiet.sanPham.length || d.chiTiet.tong) ? d.chiTiet : null;
  const tt = STATUS_META[d.trangThaiKhach as LeadStatusValue];
  return (
    <li className={cn("hc-panel space-y-2 p-3 text-sm", !goiLai(d) && !daLen(d) && !daBo(d) && "border-amber-500/50", daBo(d) && "opacity-60")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-xs">{d.ma || "—"}</p>
          <Link href={`/lead/${d.hoSoId}`} className="font-medium hover:underline">
            {d.ten}
          </Link>{" "}
          <span className="text-muted-foreground tabular-nums">· {d.sdt}</span>
          <p className="text-muted-foreground text-xs">Đặt lúc {formatDateTime(d.luc)}</p>
          {d.maDoiTac && <p className="text-primary text-xs font-medium">Nguồn: Đối tác – {d.maDoiTac}</p>}
        </div>
        <div className="shrink-0 text-right">
          {goiLai(d) ? (
            <span className="rounded bg-sky-500/12 px-1.5 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">Xin gọi lại</span>
          ) : (
            <p className="font-heading text-base font-bold tabular-nums">{formatMoney(d.tong)}</p>
          )}
        </div>
      </div>

      {ct ? (
        <div className="space-y-0.5 text-xs">
          {ct.sanPham.map((x, i) => (
            <p key={i} className="flex justify-between gap-2">
              <span>
                {x.ten} × {x.sl}
              </span>
              <span className="tabular-nums">{x.gia ? formatMoney(x.gia * x.sl) : ""}</span>
            </p>
          ))}
          {!goiLai(d) && (
            <p className="text-muted-foreground border-t pt-0.5">
              Tạm tính {formatMoney(ct.tamTinh)}
              {ct.giam ? ` · giảm ${formatMoney(ct.giam)}${ct.hang ? ` (hạng ${ct.hang})` : ""}${ct.maGiam ? ` · mã ${ct.maGiam}` : ""}` : ""} · ship{" "}
              {formatMoney(ct.phiShip)}
              {ct.thanhToan ? ` · ${ct.thanhToan}` : ""}
              {ct.qua ? ` · quà: ${ct.qua}` : ""}
            </p>
          )}
          {ct.diaChi && <p className="text-muted-foreground">Giao: {ct.diaChi}</p>}
        </div>
      ) : (
        d.ghiChu && <p className="text-xs whitespace-pre-wrap">{d.ghiChu.replace(/^🌐\s*/, "")}</p>
      )}

      <div className="flex flex-wrap items-center gap-1.5 border-t pt-2 text-xs">
        <span className="rounded px-1.5 py-0.5" style={tt ? { background: `color-mix(in oklab, var(${tt.cssVar}) 14%, transparent)` } : undefined}>
          {tt?.label ?? d.trangThaiKhach}
        </span>
        <span className="text-muted-foreground">{d.phuTrach ? `· ${d.phuTrach}` : "· chưa chia"}</span>
        {d.donNhanh.length === 0 && !goiLai(d) && !daBo(d) && <span className="font-medium text-amber-700 dark:text-amber-300">· chưa lên đơn Nhanh</span>}
        {d.donNhanh.map((x) => (
          <Link key={x.id} href={`/tinh-trang-don/${x.id}`} className="bg-muted rounded px-1.5 py-0.5 hover:underline">
            #{x.ma} · {tenTrangThaiNhanh(x.maTt) ?? x.trangThai} · {formatMoney(x.tien)}
          </Link>
        ))}
      </div>
      {/* 04/11/2026 — chủ: thêm nút Zalo nhắn trực tiếp cho khách + copy chi tiết đơn. */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <NutZalo phone={d.sdt} className="size-auto h-7 rounded-md px-2.5 text-xs pointer-coarse:size-auto pointer-coarse:h-9" />
        {!goiLai(d) && <NutCopyDon noiDung={vanBanCopyDonWeb(d)} />}
        {laAdmin && d.chiTiet && (
          <SuaXoaDonWeb leadId={d.leadId} don={d.chiTiet} coDon={d.donNhanh.length > 0 || d.trangThaiKhach === "chot" || d.trangThaiKhach === "len_don"} />
        )}
      </div>
    </li>
  );
}
