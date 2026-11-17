import Link from "next/link";
import { Globe, PackageCheck, PhoneCall, ShoppingCart, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { dsDonWeb, dsMaDoiTac, type DongDonWeb } from "@/lib/don-web";
import { tenTrangThaiNhanh } from "@/lib/nhanh-trang-thai";
import { STATUS_META, type LeadStatusValue } from "@/lib/status-meta";
import { formatDateTime, formatMoney, resolvePeriod } from "@/lib/format";
import { PeriodFilter } from "@/components/period-filter";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { StatTile } from "@/components/stat-tile";
import { EmptyState } from "@/components/empty-state";
import { docSoHien, HienThem } from "@/components/hien-them";
import { cn } from "@/lib/utils";
import { NutZalo } from "@/components/nut-zalo";
import { chuaPhanHoi, nhanLienHe, thongKeDoiTac, tongThongKeDoiTac, type ThongKeDoiTac, vanBanCopyDonWeb } from "@/lib/don-web-thuan";
import { laMaDoiTac } from "@/lib/web-ket-noi";
import { SuaXoaDonWeb } from "./sua-xoa-don-web";
import { NutCopyDon } from "./nut-copy-don";
import { NutHuyDonWeb, NutKhoiPhucDonWeb } from "./huy-don-web";
import { LienHeDonWeb, mauLienHe } from "./lien-he-don-web";

export const metadata = { title: "Đơn website · Hương Chất Kids - CRM" };

type Loc = "tat_ca" | "chua" | "da_len" | "goi_lai" | "da_huy" | "chua_phan_hoi" | "knm" | "thue_bao" | "xac_nhan";
const LOC: Loc[] = ["tat_ca", "chua", "da_len", "goi_lai", "da_huy", "chua_phan_hoi", "knm", "thue_bao", "xac_nhan"];

const daLen = (d: DongDonWeb) => d.donNhanh.some((x) => x.trangThai !== "huy");
const goiLai = (d: DongDonWeb) => d.loai === "callback";
/** Khách đã bị đánh dấu Bỏ (đơn thử, khách huỷ) — không còn là việc chờ xử lý. */
const daBo = (d: DongDonWeb) => d.trangThaiKhach === "bo";
/** Đã hủy trong CRM (10/11/2026): chỉ hiện ở mục "Đã hủy", không tính vào số liệu. */
const daHuy = (d: DongDonWeb) => d.huy != null;

/**
 * ĐƠN WEBSITE (15/10/2026 — chủ: "kéo phần đơn website ra 1 tab riêng và hiển thị hết các đơn
 * website đổ về"). Mọi đơn huongchatkids.vn gửi về CRM (webhook web-don): chi tiết đơn, người xử
 * lý, đơn Nhanh đã lên + trạng thái Nhanh. lib/don-web.ts.
 */
export default async function DonWebPage({ searchParams }: { searchParams: Promise<{ loc?: string; q?: string; doiTac?: string; period?: string; from?: string; to?: string; n?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const loc: Loc = LOC.includes(sp.loc as Loc) ? (sp.loc as Loc) : "tat_ca";
  const q = (sp.q ?? "").trim();
  const doiTac = laMaDoiTac(sp.doiTac) ? sp.doiTac : "";
  // Kỳ chỉ áp cho doanh thu đối tác, và cho danh sách khi đang xem một đối tác. Danh sách chung vẫn hiện đủ để không sót đơn chờ xử lý cũ.
  const ky = resolvePeriod(sp.period, sp.from, sp.to);
  const trongKy = { tu: ky.from, den: ky.to };
  const [ds, dsKy, cacMa] = await Promise.all([
    dsDonWeb(project.id, { q, doiTac, ...(doiTac ? trongKy : {}) }),
    dsDonWeb(project.id, trongKy),
    dsMaDoiTac(project.id),
  ]);
  const tkKy = thongKeDoiTac(dsKy);
  const tkDoiTac = doiTac ? tkKy.filter((t) => t.ma === doiTac) : tkKy;
  const giuKy = { ...(sp.period ? { period: sp.period } : {}), ...(sp.from ? { from: sp.from } : {}), ...(sp.to ? { to: sp.to } : {}) };
  const hrefMa = (ma: string) => `/don-web?${new URLSearchParams({ ...giuKy, ...(ma ? { doiTac: ma } : {}) })}`;

  const conHieuLuc = ds.filter((d) => !daHuy(d));
  const dsHuy = ds.filter(daHuy);
  const datHang = conHieuLuc.filter((d) => !goiLai(d));
  const goiLaiDs = conHieuLuc.filter(goiLai);
  const daLenDs = datHang.filter(daLen);
  const chua = datHang.filter((d) => !daLen(d) && !daBo(d));
  const soBo = datHang.filter((d) => !daLen(d) && daBo(d)).length;
  const tongTien = datHang.reduce((t, d) => t + d.tong, 0);
  // Kết quả gọi (12/11/2026). "Chưa phản hồi" = lần ghi gần nhất KNM / Thuê bao, gọi lâu nhất lên đầu để chăm tiếp.
  const chuaPh = conHieuLuc.filter((d) => chuaPhanHoi(d.lienHe)).sort((a, b) => a.lienHe!.luc.localeCompare(b.lienHe!.luc));
  const theoKq = (kq: string) => conHieuLuc.filter((d) => d.lienHe?.kq === kq);
  const hien =
    loc === "chua" ? chua
    : loc === "da_len" ? daLenDs
    : loc === "goi_lai" ? goiLaiDs
    : loc === "da_huy" ? dsHuy
    : loc === "chua_phan_hoi" ? chuaPh
    : loc === "knm" || loc === "thue_bao" || loc === "xac_nhan" ? theoKq(loc)
    : conHieuLuc;
  const href = (l: Loc, n?: number) =>
    `/don-web?${new URLSearchParams({ ...(l !== "tat_ca" ? { loc: l } : {}), ...(q ? { q } : {}), ...(doiTac ? { doiTac } : {}), ...giuKy, ...(n ? { n: String(n) } : {}) })}`;
  // 50 thẻ trước, bấm Hiện thêm (17/11/2026): đổ cả ~500 thẻ làm trang ~2MB / RSC ~500KB — chuyển mục bằng next/link bị Next bỏ dở.
  const soHien = docSoHien(sp.n, 1000);

  return (
    <div className="space-y-3">
      <PageHeader icon={Globe} title="Đơn website" description={`${project.name} · mọi đơn từ huongchatkids.vn đổ về CRM`} />

      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={ShoppingCart} tone="primary" accent label="Đơn đặt hàng web" count={datHang.length} sub={`${goiLaiDs.length} khách xin gọi lại`} />
        <StatTile icon={Wallet} tone="green" label="Tổng giá trị đơn web" value={formatMoney(tongTien)} sub="theo tổng web báo" />
        <StatTile icon={PackageCheck} label="Đã lên đơn Nhanh" count={daLenDs.length} sub={datHang.length ? `${Math.round((daLenDs.length / datHang.length) * 100)}% đơn web` : "—"} />
        <StatTile icon={PhoneCall} tone="red" label="Chưa xử lý" count={chua.length} sub={`chưa có đơn Nhanh${soBo ? ` · ${soBo} đơn đã bỏ` : ""}`} />
      </div>

      <form className="hc-panel flex flex-wrap items-center gap-2 p-2" action="/don-web">
        {(
          [
            ["tat_ca", `Tất cả (${conHieuLuc.length})`],
            ["chua", `Chưa xử lý (${chua.length})`],
            ["da_len", `Đã lên đơn (${daLenDs.length})`],
            ["goi_lai", `Xin gọi lại (${goiLaiDs.length})`],
            ["da_huy", `Đã hủy (${dsHuy.length})`],
            ["chua_phan_hoi", `Chưa phản hồi (${chuaPh.length})`],
            ["knm", `KNM (${theoKq("knm").length})`],
            ["thue_bao", `Thuê bao (${theoKq("thue_bao").length})`],
            ["xac_nhan", `Đã xác nhận (${theoKq("xac_nhan").length})`],
          ] as [Loc, string][]
        ).map(([v, n]) => (
          // <a> tải lại trang (17/11/2026): trên trang này next/link chuyển nhanh bị bỏ dở ở các mục có thẻ đơn kèm chip đơn Nhanh
          // ("Tất cả", "Đã lên đơn", "Đã huỷ" — không phụ thuộc kích thước, rà soát bằng Edge headless). Danh sách 50 thẻ nên tải lại nhanh.
          <a
            key={v}
            href={href(v)}
            className={cn(
              "rounded-md border px-2.5 py-1 text-xs font-medium",
              v === "chua_phan_hoi" && "border-amber-500/50",
              loc === v ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50",
            )}
          >
            {n}
          </a>
        ))}
        {loc !== "tat_ca" && <input type="hidden" name="loc" value={loc} />}
        {doiTac && <input type="hidden" name="doiTac" value={doiTac} />}
        {Object.entries(giuKy).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <input name="q" defaultValue={q} placeholder="Mã HCK / tên / SĐT…" className="border-input bg-card ml-auto h-8 min-w-0 rounded-md border px-2 text-xs" />
      </form>

      <section className="hc-panel space-y-3 p-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-heading text-sm font-semibold">Doanh thu theo mã đối tác</h2>
            <p className="text-muted-foreground text-xs">
              {ky.label} · tính theo ngày khách đặt trên web ·{" "}
              <Link href="/doanh-thu-ctv" className="text-primary hover:underline">
                Chi tiết từng đơn →
              </Link>{" "}
              ·{" "}
              {/* 16/11/2026 — chủ: "doanh thu của các CTV, đối tác hãy cho tôi công cụ xuất excel". */}
              <a
                href={`/api/export/doanh-thu-ctv?${new URLSearchParams({ project: String(project.id), ...giuKy, ...(doiTac ? { ctv: doiTac } : {}) })}`}
                className="text-primary font-medium hover:underline"
                download
              >
                Xuất Excel doanh thu đối tác
              </a>
            </p>
          </div>
          <PeriodFilter period={ky.key} from={sp.from} to={sp.to} giuThem={{ doiTac: doiTac || undefined }} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-muted-foreground text-xs">Mã đối tác:</span>
          {["", ...cacMa].map((ma) => (
            <a key={ma || "tat-ca"} href={hrefMa(ma)} aria-current={doiTac === ma ? "true" : undefined} className={cn("rounded-md border px-2.5 py-1 text-xs font-medium", doiTac === ma ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted")}>
              {ma || "Tất cả"}
            </a>
          ))}
        </div>
        {tkDoiTac.length === 0 ? (
          <p className="text-muted-foreground text-sm">{cacMa.length === 0 ? "Chưa có đơn nào đến từ đối tác." : "Không có đơn đối tác trong kỳ này."}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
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
                  <DongDoiTac key={t.ma} t={t} href={hrefMa(t.ma)} />
                ))}
                {!doiTac && tkDoiTac.length > 1 && <DongDoiTac t={tongThongKeDoiTac(tkDoiTac)} />}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {hien.length === 0 ? (
        <EmptyState icon={Globe} title="Không có đơn" description="Chưa có đơn website nào trong mục này." />
      ) : (
        <ul className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(340px,1fr))]">
          {hien.slice(0, soHien).map((d) => (
            <TheDonWeb key={d.leadId} d={d} laAdmin={user.role === "admin"} />
          ))}
        </ul>
      )}
      <HienThem taiLai dangHien={soHien} tong={hien.length} href={(n) => href(loc, n)} />
      <p className="text-muted-foreground text-xs">
        Đơn web về CRM từ 29/09/2026 (khi nối webhook). Đơn trước đó nằm ở Google Sheet cũ của web.
      </p>
    </div>
  );
}

function DongDoiTac({ t, href }: { t: ThongKeDoiTac; href?: string }) {
  return (
    <tr className={cn("border-t tabular-nums [&>td]:px-2 [&>td]:py-1.5 [&>td]:text-right [&>td:first-child]:text-left", !href && "font-semibold")}>
      <td>
        {href ? (
          <Link href={href} className="text-primary font-medium hover:underline">
            {t.ma}
          </Link>
        ) : (
          t.ma
        )}
      </td>
      <td>{t.soDon}</td>
      <td>{formatMoney(t.giaTriWeb)}</td>
      <td>{formatMoney(t.doanhThuDaGiao)}</td>
      <td>{t.chuaLen}</td>
      <td>{t.dangXuLy}</td>
      <td>{t.daGiao}</td>
      <td>{t.hoanHuy}</td>
    </tr>
  );
}

function TheDonWeb({ d, laAdmin }: { d: DongDonWeb; laAdmin: boolean }) {
  // Chi tiết đọc ngược từ nhật ký mà không ra sản phẩm/tổng → hiện nguyên dòng nhật ký.
  const ct = d.chiTiet && (d.chiTiet.sanPham.length || d.chiTiet.tong) ? d.chiTiet : null;
  const tt = STATUS_META[d.trangThaiKhach as LeadStatusValue];
  return (
    <li className={cn("hc-panel space-y-2 p-3 text-sm", !daHuy(d) && !goiLai(d) && !daLen(d) && !daBo(d) && "border-amber-500/50", (daBo(d) || daHuy(d)) && "opacity-70")}>
      {d.huy && (
        <p className="bg-destructive/10 text-destructive rounded px-2 py-1 text-xs">
          Đã hủy{d.huy.lyDo ? ` — ${d.huy.lyDo}` : ""}
          {d.huy.ten ? ` · ${d.huy.ten}` : ""}
          {d.huy.luc ? ` · ${formatDateTime(d.huy.luc)}` : ""}
        </p>
      )}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-xs">{d.ma || "—"}</p>
          <Link href={`/lead/${d.hoSoId}`} className="font-medium hover:underline">
            {d.ten}
          </Link>{" "}
          <span className="text-muted-foreground tabular-nums">· {d.sdt}</span>
          <p className="text-muted-foreground text-xs">Đặt lúc {formatDateTime(d.luc)}</p>
          {d.maDoiTac && <p className="text-primary text-xs font-medium">Nguồn: Đối tác – {d.maDoiTac}</p>}
          {d.lienHe && (
            <p className="mt-0.5 text-xs">
              <span className={cn("rounded px-1.5 py-0.5 font-medium", mauLienHe(d.lienHe.kq))}>{nhanLienHe(d.lienHe)}</span>
              <span className="text-muted-foreground">
                {" "}
                · {formatDateTime(d.lienHe.luc)}
                {d.lienHe.ten ? ` · ${d.lienHe.ten}` : ""}
              </span>
            </p>
          )}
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
        {d.donNhanh.length === 0 && !goiLai(d) && !daBo(d) && !daHuy(d) && <span className="font-medium text-amber-700 dark:text-amber-300">· chưa lên đơn Nhanh</span>}
        {d.donNhanh.map((x) => (
          <Link key={x.id} href={`/tinh-trang-don/${x.id}`} className="bg-muted rounded px-1.5 py-0.5 hover:underline">
            #{x.ma} · {tenTrangThaiNhanh(x.maTt) ?? x.trangThai} · {formatMoney(x.tien)}
            {x.upsale > 0 && <span className="text-violet-700 dark:text-violet-300"> · upsale {formatMoney(x.upsale)}</span>}
          </Link>
        ))}
      </div>
      {!daHuy(d) && <LienHeDonWeb leadId={d.leadId} ma={d.ma} lienHe={d.lienHe} />}
      {/* 04/11/2026 — chủ: thêm nút Zalo nhắn trực tiếp cho khách + copy chi tiết đơn. */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <NutZalo phone={d.sdt} className="size-auto h-7 rounded-md px-2.5 text-xs pointer-coarse:size-auto pointer-coarse:h-9" />
        {!goiLai(d) && <NutCopyDon noiDung={vanBanCopyDonWeb(d)} />}
        {daHuy(d) ? <NutKhoiPhucDonWeb leadId={d.leadId} ma={d.ma} /> : <NutHuyDonWeb leadId={d.leadId} ma={d.ma} />}
        {laAdmin && d.chiTiet && (
          <SuaXoaDonWeb leadId={d.leadId} don={d.chiTiet} coDon={d.donNhanh.length > 0 || d.trangThaiKhach === "chot" || d.trangThaiKhach === "len_don"} />
        )}
      </div>
    </li>
  );
}
