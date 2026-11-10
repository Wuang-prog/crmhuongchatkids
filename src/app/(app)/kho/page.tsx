import Link from "next/link";
import { sql } from "drizzle-orm";
import { AlertTriangle, ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Boxes, Package, PackageSearch, PackageX, Search, Truck, Undo2, Wallet, Warehouse } from "lucide-react";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { dongSpSql, slDongSql, tenDongSql } from "@/lib/tien-hang-don";
import { formatDateTime, formatMoney, vnDateString } from "@/lib/format";
import { phieuKhoJob, tonKhoJob, type DongTon } from "@/lib/kho";
import { OGiaVon } from "./gia-von-client";
import { mucTon, nhanPhieu, soNgayDuBan, type MucTon } from "@/lib/kho-thuan";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { StatTile } from "@/components/stat-tile";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { docSoHien, HienThem } from "@/components/hien-them";
import { cuaHangCuaJob } from "@/lib/kho";
import { dsButToan, layMocKho } from "@/lib/kho-crm";
import { NhapKhoForm, NutResetKho, NutXoaNhap } from "./kho-client";
import { dsPhieuNhap, dsTonDau, phieuNhanhCanXem } from "@/lib/kho-nhap-dau";
import { PhieuNhapPanel, TonDauPanel } from "./nhap-dau-client";
import { ClipboardPen } from "lucide-react";
import { nhanhProducts } from "@/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { NhapFileKho } from "./nhap-file-client";
import { NutNhanHoan } from "./nhan-hoan-client";
import { NutMoThung } from "./mo-thung-client";
import { dsCapThung } from "@/lib/kho-mo-thung";
import { dsDaNhanHoan, dsDonHoan, type DonHoan } from "@/lib/kho-hoan";
import { tenTrangThaiNhanh } from "@/lib/nhanh-trang-thai";
import { FileBarChart } from "lucide-react";
import { resolvePeriod } from "@/lib/format";
import { PeriodFilter } from "@/components/period-filter";
import { BangXnt, ngayVnTu, thamSoKy, type KyBaoCao } from "./bao-cao-xnt";

export const metadata = { title: "Kho · Hương Chất Kids - CRM" };

/**
 * KHO TỔNG (01/10/2026 — vai trò `kho`, chủ chọn "Đơn + tồn kho, không doanh thu").
 * Hai tab: ĐƠN HÀNG (mã đơn, hàng, COD, hãng VC, trạng thái — KHÔNG tên/SĐT khách, không
 * tổng doanh thu) và TỒN KHO (danh mục Nhanh của cửa hàng job, ít hàng lên trước).
 * Chỉ đọc. Admin/QL cũng mở được để xem như kho thấy.
 *
 * 19/10/2026 — chủ: "thêm cho tôi tab Kho trong CRM tương tự với kho trên Nhanh". Ba bảng như
 * module Kho của Nhanh: TỒN KHO (tồn / đang giao / tạm giữ / lỗi / đang chuyển / có thể bán +
 * bán 30 ngày, đủ bán bao lâu; giá vốn & giá trị tồn chỉ admin/QL), XUẤT NHẬP KHO (phiếu Nhanh
 * bill/list), XUẤT BÁN (đơn hàng — bảng cũ). lib/kho.ts. Menu "Kho" cho admin/QL.
 */
const TT: Record<string, { nhan: string; mau: string }> = {
  cho_xac_nhan: { nhan: "Chờ xác nhận", mau: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" },
  da_xac_nhan: { nhan: "Đã xác nhận", mau: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200" },
  dang_giao: { nhan: "Đang giao", mau: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200" },
  da_giao: { nhan: "Đã giao", mau: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200" },
  tra_hang: { nhan: "Hoàn", mau: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200" },
  huy: { nhan: "Huỷ", mau: "bg-muted text-muted-foreground" },
};

const ngayHopLe = (s: string | undefined) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);

export default async function KhoPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; tu?: string; den?: string; tt?: string; q?: string; loc?: string; xep?: string; loai?: string; n?: string; period?: string; from?: string; to?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "kho"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const tab = sp.tab === "don" ? "don" : sp.tab === "phieu" ? "phieu" : sp.tab === "hoan" ? "hoan" : sp.tab === "nhap" ? "nhap" : sp.tab === "bao_cao" ? "bao_cao" : "ton";
  // GIÁ VỐN / GIÁ TRỊ TỒN / TIỀN PHIẾU NHẬP: CHỈ ADMIN (30/10/2026 — chủ: "giá vốn này chỉ tài khoản admin được
  // thấy còn các tài khoản khác không được nhìn"). Trước: mọi vai trò trừ kho. Ẩn bằng KHÔNG RENDER ở máy chủ.
  const xemTien = user.role === "admin";
  // Ẩn / hiện (19/10/2026): mặc định 50 dòng, "Hiện thêm" qua ?n= (components/hien-them.tsx).
  const soHien = docSoHien(sp.n);
  const q = (sp.q ?? "").trim();

  const homNay = vnDateString();
  const tu = ngayHopLe(sp.tu) ?? vnDateString(new Date(Date.parse(`${homNay}T00:00:00+07:00`) - 6 * 86_400_000));
  const den = ngayHopLe(sp.den) ?? homNay;
  const tt = sp.tt && TT[sp.tt] ? sp.tt : "";

  const href = (o: Record<string, string>) => {
    const p = new URLSearchParams({ tab, tu, den, ...(tt ? { tt } : {}), ...(q ? { q } : {}), ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/kho?${p}`;
  };

  // HÀNG HOÀN (02/11/2026): số đơn chờ kho nhận — hiện trên tab, đỏ khi có đơn chờ > 3 ngày.
  const chKho = await cuaHangCuaJob(project.id);
  const hoan = chKho && (await layMocKho(chKho.khoa)) ? await dsDonHoan(chKho.khoa) : null;
  const hoanTre = hoan ? hoan.choNhan.filter((d) => d.soNgay > 3).length + hoan.dangVe.filter((d) => d.soNgay > 7).length : 0;

  return (
    <div className="space-y-3">
      <PageHeader
        icon={Warehouse}
        title="Kho"
        description={`${project.name} · tồn kho, xuất nhập kho, xuất bán theo Nhanh — chỉ xem`}
      />
      <nav className="flex flex-wrap gap-1.5" aria-label="Chọn bảng">
        {[
          { k: "ton", nhan: "Tồn kho", Icon: PackageSearch },
          { k: "nhap", nhan: "Tồn đầu & phiếu nhập", Icon: ClipboardPen },
          { k: "bao_cao", nhan: "Báo cáo xuất nhập tồn", Icon: FileBarChart },
          { k: "phieu", nhan: "Xuất nhập kho", Icon: ArrowLeftRight },
          { k: "don", nhan: "Xuất bán (đơn hàng)", Icon: Package },
          ...(hoan ? [{ k: "hoan", nhan: "Hàng hoàn", Icon: Undo2 }] : []),
        ].map(({ k, nhan, Icon }) => (
          <Link
            key={k}
            href={`/kho?tab=${k}`}
            aria-current={tab === k ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium pointer-coarse:min-h-11",
              tab === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden /> {nhan}
            {k === "hoan" && hoan && hoan.choNhan.length > 0 && (
              <span className={cn("rounded-full px-1.5 text-[11px] font-bold tabular-nums", hoanTre ? "bg-rose-600 text-white" : tab === k ? "bg-white/25" : "bg-amber-100 text-amber-800")}>
                {hoan.choNhan.length}
              </span>
            )}
          </Link>
        ))}
      </nav>
      {tab === "nhap" ? (
        <BangNhapDau projectId={project.id} xemTien={xemTien} laAdmin={user.role === "admin"} loc={{ period: sp.period, from: sp.from, to: sp.to, q }} />
      ) : tab === "bao_cao" ? (
        <BangXnt projectId={project.id} tenCuaHang={project.name} sp={{ period: sp.period, from: sp.from, to: sp.to }} q={q} xemTien={xemTien} />
      ) : tab === "hoan" && hoan && chKho ? (
        <BangHoan projectId={project.id} khoa={chKho.khoa} hoan={hoan} anKhach={user.role === "kho"} />
      ) : tab === "don" ? (
        <BangDon projectId={project.id} tu={tu} den={den} tt={tt} q={q} href={href} soHien={soHien} />
      ) : tab === "phieu" ? (
        <BangPhieu projectId={project.id} q={q} loai={sp.loai === "nhap" || sp.loai === "xuat" ? sp.loai : ""} xemTien={xemTien} vaiTro={user.role} />
      ) : (
        <BangTon projectId={project.id} q={q} loc={sp.loc ?? ""} xep={sp.xep ?? ""} xemTien={xemTien} soHien={soHien} vaiTro={user.role} />
      )}
    </div>
  );
}

async function BangDon({
  projectId,
  tu,
  den,
  tt,
  q,
  href,
  soHien,
}: {
  projectId: number;
  tu: string;
  den: string;
  tt: string;
  q: string;
  href: (o: Record<string, string>) => string;
  soHien: number;
}) {
  const khoang = sql`s.created_at >= ${`${tu}T00:00:00+07:00`}::timestamptz and s.created_at < (${`${den}T00:00:00+07:00`}::timestamptz + interval '1 day')`;
  // Khách sỉ sếp giữ riêng — kho không thấy (như mọi báo cáo người không phải admin).
  const pham = sql`s.project_id = ${projectId} and s.is_mock = false and l.wholesale = false and ${khoang}`;
  const tim = q.length >= 2 ? sql`and (s.nhanh_order_id ilike ${`%${q}%`} or exists (select 1 from jsonb_array_elements(${dongSpSql("s")}) p where ${tenDongSql("p")} ilike ${`%${q}%`}))` : sql``;
  const [dem, rows] = await Promise.all([
    db.execute<{ status: string; n: number }>(sql`
      select s.status::text as status, count(*)::int as n
      from shipping_orders s join leads l on l.id = s.lead_id
      where ${pham} ${tim} group by 1`),
    db.execute<{
      id: number;
      ma: string | null;
      luc: string;
      status: string;
      carrier: string | null;
      van_don: string | null;
      cod: string | null;
      hang: string | null;
      sl: string | null;
    }>(sql`
      select s.id, s.nhanh_order_id as ma, s.created_at as luc, s.status::text as status,
             -- Hãng + mã vận đơn: webhook Nhanh gửi trong raw_response.data.carrier (cột carrier thường trống).
             coalesce(nullif(s.carrier, ''), nullif(s.raw_response->'data'->'carrier'->>'name', '')) as carrier,
             nullif(s.raw_response->'data'->'carrier'->>'carrierCode', '') as van_don,
             s.cod_amount as cod,
             (select string_agg(coalesce(${tenDongSql("p")}, p->>'code', p->>'productCode', '?') || ' ×' || ${slDongSql("p")}::int, ' · ')
                from jsonb_array_elements(${dongSpSql("s")}) p) as hang,
             (select sum(${slDongSql("p")}) from jsonb_array_elements(${dongSpSql("s")}) p) as sl
      from shipping_orders s join leads l on l.id = s.lead_id
      where ${pham} ${tim} ${tt ? sql`and s.status = ${tt}` : sql``}
      order by s.created_at desc
      limit ${soHien}`),
  ]);
  const soTheo = new Map(dem.rows.map((r) => [r.status, Number(r.n)]));
  const tong = [...soTheo.values()].reduce((a, b) => a + b, 0);

  return (
    <>
      <form method="GET" className="hc-panel flex flex-wrap items-end gap-2 p-2.5">
        <input type="hidden" name="tab" value="don" />
        {tt && <input type="hidden" name="tt" value={tt} />}
        <label className="text-xs font-medium">
          Từ ngày
          <Input type="date" name="tu" defaultValue={tu} className="h-9 w-40 pointer-coarse:h-11" />
        </label>
        <label className="text-xs font-medium">
          Đến ngày
          <Input type="date" name="den" defaultValue={den} className="h-9 w-40 pointer-coarse:h-11" />
        </label>
        <Input
          name="q"
          defaultValue={q}
          placeholder="Mã đơn / tên sản phẩm…"
          className="h-9 min-w-0 flex-1 pointer-coarse:h-11"
        />
        <Button type="submit" size="sm" className="pointer-coarse:h-11">
          <Search className="size-4" /> Xem
        </Button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        <Link href={href({ tt: "" })} className={chip(!tt)}>
          Tất cả <span className="tabular-nums opacity-80">{tong.toLocaleString("vi-VN")}</span>
        </Link>
        {Object.entries(TT).map(([k, v]) => (
          <Link key={k} href={href({ tt: k })} className={chip(tt === k)}>
            {v.nhan} <span className="tabular-nums opacity-80">{(soTheo.get(k) ?? 0).toLocaleString("vi-VN")}</span>
          </Link>
        ))}
      </div>
      {rows.rows.length === 0 ? (
        <EmptyState icon={Package} title="Không có đơn" description="Đổi khoảng ngày hoặc bộ lọc." />
      ) : (
        <div className="hc-panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground border-b text-left text-xs">
              <tr>
                <th className="px-3 py-2 font-medium">Mã đơn</th>
                <th className="px-3 py-2 font-medium">Lúc lên</th>
                <th className="px-3 py-2 font-medium">Hàng</th>
                <th className="px-3 py-2 text-right font-medium">SL</th>
                <th className="px-3 py-2 text-right font-medium">COD</th>
                <th className="px-3 py-2 font-medium">Hãng VC</th>
                <th className="px-3 py-2 font-medium">Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {rows.rows.map((r) => (
                <tr key={r.id} className="border-border/60 border-b last:border-0 align-top">
                  <td className="px-3 py-2 font-mono text-xs">{r.ma ?? "—"}</td>
                  <td className="px-3 py-2 text-xs whitespace-nowrap tabular-nums">{formatDateTime(r.luc)}</td>
                  <td className="min-w-56 px-3 py-2">{r.hang ?? <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.sl ? Number(r.sl) : "—"}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{formatMoney(Number(r.cod ?? 0))}</td>
                  <td className="px-3 py-2 text-xs">
                    {r.carrier ?? "—"}
                    {r.van_don && <span className="text-muted-foreground block font-mono">{r.van_don}</span>}
                  </td>
                  <td className="px-3 py-2">
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", TT[r.status]?.mau)}>
                      {TT[r.status]?.nhan ?? r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <HienThem dangHien={soHien} tong={tt ? (soTheo.get(tt) ?? 0) : tong} href={(n) => href({ n: String(n) })} />
    </>
  );
}

const MUC: Record<MucTon, { nhan: string; mau: string }> = {
  con: { nhan: "Còn hàng", mau: "" },
  sap_het: { nhan: "Sắp hết", mau: "text-amber-600" },
  het: { nhan: "Hết hàng", mau: "text-destructive" },
  am: { nhan: "Tồn âm", mau: "text-destructive" },
};

const so = (n: number) => (n ? n.toLocaleString("vi-VN") : "—");

async function BangTon({ projectId, q, loc, xep, xemTien, soHien, vaiTro }: { projectId: number; q: string; loc: string; xep: string; xemTien: boolean; soHien: number; vaiTro: string }) {
  const kq = await tonKhoJob(projectId);
  if (!kq) {
    return <EmptyState icon={PackageSearch} title="Job chưa cắm Nhanh" description="Chưa có danh mục sản phẩm để xem tồn kho." />;
  }
  const tuKhoa = q.toLowerCase();
  const timDuoc = kq.ds.filter((r) => q.length < 2 || r.name.toLowerCase().includes(tuKhoa) || (r.code ?? "").toLowerCase().includes(tuKhoa));
  const dem: Record<MucTon, number> = { con: 0, sap_het: 0, het: 0, am: 0 };
  for (const r of timDuoc) dem[mucTon(r)]++;
  const locHop = loc === "con" || loc === "sap_het" || loc === "het" || loc === "am" ? (loc as MucTon) : null;
  const ds = timDuoc.filter((r) => !locHop || mucTon(r) === locHop);
  const ngay = (r: DongTon) => soNgayDuBan(r.coTheBan, r.ban30);
  ds.sort((x, y) =>
    xep === "ban"
      ? y.ban30 - x.ban30
      : xep === "ngay"
        ? (ngay(x) ?? 1e9) - (ngay(y) ?? 1e9)
        : xep === "ten"
          ? x.name.localeCompare(y.name, "vi")
          : x.coTheBan - y.coTheBan || x.name.localeCompare(y.name, "vi"),
  );
  // Tổng CỘNG CẢ SỐ ÂM — đúng như Nhanh tính (đối chiếu 19/10/2026: HCMAB −917, HC COS 1.991).
  const tongTon = timDuoc.reduce((t, r) => t + r.ton, 0);
  const tongBan = timDuoc.reduce((t, r) => t + r.coTheBan, 0);
  const tonDuong = timDuoc.reduce((t, r) => t + Math.max(0, r.ton), 0);
  const giaTri = timDuoc.reduce((t, r) => t + Math.max(0, r.ton) * r.giaVon, 0);
  // Mở thùng bán gói lẻ (02/11/2026, lib/kho-mo-thung.ts): cặp thùng / gói của cửa hàng.
  const chTon = kq.moc ? await cuaHangCuaJob(projectId) : null;
  const caps = chTon ? await dsCapThung(chTon.khoa) : [];
  // Tồn CRM (19/10/2026, lib/kho-crm.ts): có mốc reset → cột Nhập / Đã xuất / Tồn / Đang xử lý.
  // 02/11/2026: xuất kho khi đơn ĐÃ ĐÓNG GÓI (không đợi giao thành công).
  const crm = kq.moc;
  const href = (o: Record<string, string>) => {
    const p = new URLSearchParams({ tab: "ton", ...(q ? { q } : {}), ...(locHop ? { loc: locHop } : {}), ...(xep ? { xep } : {}), ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/kho?${p}`;
  };

  return (
    <>
      <div className="hc-panel flex flex-wrap items-center gap-2 p-2.5 text-sm">
        <span className="min-w-0 flex-1">
          {crm ? (
            <>
              <b>Tồn tính trong CRM</b> từ mốc reset {formatDateTime(crm.mocLuc)}
              {crm.boi ? ` (${crm.boi})` : ""}: + phiếu nhập Nhanh + nhập tay − đơn đã đóng gói (xuất kho); đơn hoàn về kho được cộng lại.
            </>
          ) : (
            <span className="text-muted-foreground">Đang hiện số tồn của Nhanh. Admin bấm “Reset tồn về 0” để CRM tự tính tồn từ 0.</span>
          )}
        </span>
        {crm && ["admin", "ql", "kho"].includes(vaiTro) && (
          <NhapKhoForm
            projectId={projectId}
            choGiam={vaiTro === "admin"}
            sanPham={kq.ds.map((r) => ({ nhanhId: r.nhanhId, ten: r.name, ma: r.code })).sort((a, b) => a.ten.localeCompare(b.ten, "vi"))}
          />
        )}
        {crm && ["admin", "ql", "kho"].includes(vaiTro) && <NhapFileKho projectId={projectId} laAdmin={vaiTro === "admin"} />}
        {crm && ["admin", "ql", "kho"].includes(vaiTro) && <NutMoThung projectId={projectId} caps={caps} laAdmin={vaiTro === "admin"} />}
        {vaiTro === "admin" && <NutResetKho projectId={projectId} daCoMoc={Boolean(crm)} />}
      </div>
      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Boxes} tone="primary" accent label="Tổng tồn kho" value={tongTon.toLocaleString("vi-VN")} sub={`${timDuoc.length.toLocaleString("vi-VN")} mã · có thể bán ${tongBan.toLocaleString("vi-VN")} · hàng thực ở mã còn hàng ${tonDuong.toLocaleString("vi-VN")}`} />
        <StatTile icon={AlertTriangle} tone="amber" label="Sắp hết (< 10)" count={dem.sap_het} sub="theo số có thể bán" />
        <StatTile icon={PackageX} tone="red" label="Hết hàng" count={dem.het + dem.am} sub={dem.am ? `${dem.am} mã tồn âm — ${crm ? "giao nhiều hơn đã nhập, cần nhập kho" : "kiểm lại trên Nhanh"}` : "có thể bán = 0"} />
        {xemTien ? (
          <StatTile icon={Wallet} tone="green" label="Giá trị tồn (giá vốn)" value={formatMoney(giaTri)} sub={`tồn × giá vốn (Nhanh, hoặc admin sửa tay${timDuoc.some((r) => r.giaVonSua) ? ` · ${timDuoc.filter((r) => r.giaVonSua).length} mã đã sửa` : ""})`} />
        ) : (
          <StatTile icon={Package} label="Còn hàng" count={dem.con} sub="có thể bán ≥ 10" />
        )}
      </div>
      <form method="GET" className="hc-panel flex flex-wrap items-center gap-2 p-2.5">
        <input type="hidden" name="tab" value="ton" />
        {locHop && <input type="hidden" name="loc" value={locHop} />}
        <Input name="q" defaultValue={q} placeholder="Tên / mã sản phẩm…" className="h-9 min-w-0 flex-1 pointer-coarse:h-11" />
        <select name="xep" defaultValue={xep} aria-label="Sắp xếp" className="border-input bg-card h-9 rounded-md border px-2 text-sm pointer-coarse:h-11">
          <option value="">Ít hàng trước</option>
          <option value="ngay">Sắp cạn (theo ngày đủ bán)</option>
          <option value="ban">Bán chạy 30 ngày</option>
          <option value="ten">Tên A–Z</option>
        </select>
        <Button type="submit" size="sm" className="pointer-coarse:h-11">
          <Search className="size-4" /> Xem
        </Button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        <Link href={href({ loc: "" })} className={chip(!locHop)}>
          Tất cả <span className="tabular-nums opacity-80">{timDuoc.length.toLocaleString("vi-VN")}</span>
        </Link>
        {(Object.keys(MUC) as MucTon[]).map((k) => (
          <Link key={k} href={href({ loc: k })} className={chip(locHop === k)}>
            {MUC[k].nhan} <span className="tabular-nums opacity-80">{dem[k].toLocaleString("vi-VN")}</span>
          </Link>
        ))}
      </div>
      {ds.length === 0 ? (
        <EmptyState icon={PackageSearch} title="Không có sản phẩm" description="Đổi từ khoá hoặc bộ lọc." />
      ) : (
        <div className="hc-panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground border-b text-left text-xs">
              <tr>
                <th className="px-3 py-2 font-medium">Sản phẩm</th>
                {crm ? (
                  <>
                    <th className="px-2 py-2 text-right font-medium">Nhập</th>
                    <th className="px-2 py-2 text-right font-medium" title="Đơn đã đóng gói trở đi (xuất kho), trừ đơn đã hoàn về kho">Đã xuất</th>
                  </>
                ) : null}
                <th className="px-2 py-2 text-right font-medium">Tồn</th>
                <th className="px-2 py-2 text-right font-medium" title={crm ? "Đơn đang xử lý CHƯA trừ kho: chưa đóng gói (hoặc đóng gói trước 02/11, trừ khi giao xong)" : undefined}>
                  {crm ? "Đang xử lý" : "Đang giao"}
                </th>
                {!crm && (
                  <>
                    <th className="px-2 py-2 text-right font-medium">Tạm giữ</th>
                    <th className="px-2 py-2 text-right font-medium">Lỗi</th>
                    <th className="px-2 py-2 text-right font-medium">Đang chuyển</th>
                  </>
                )}
                <th className="px-2 py-2 text-right font-medium">Có thể bán</th>
                <th className="px-2 py-2 text-right font-medium" title="Đơn Nhanh + đơn sàn 30 ngày, trừ huỷ/hoàn">Bán 30 ngày</th>
                <th className="px-2 py-2 text-right font-medium">Đủ bán</th>
                {xemTien && <th className="px-2 py-2 text-right font-medium">Giá vốn</th>}
                {xemTien && <th className="px-2 py-2 text-right font-medium">Giá trị tồn</th>}
                <th className="px-3 py-2 text-right font-medium">Giá bán</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {ds.slice(0, soHien).map((r) => {
                const m = mucTon(r);
                const n = ngay(r);
                return (
                  <tr key={r.id} className="border-border/60 border-b last:border-0">
                    <td className="min-w-56 px-3 py-1.5">
                      {r.name}
                      {r.code && <span className="text-muted-foreground block font-mono text-[11px]">{r.code}</span>}
                    </td>
                    {crm && (
                      <>
                        <td className="text-muted-foreground px-2 py-1.5 text-right">{so(r.nhapMoc ?? 0)}</td>
                        <td className="text-muted-foreground px-2 py-1.5 text-right">{so(r.daGiaoMoc ?? 0)}</td>
                      </>
                    )}
                    <td className="px-2 py-1.5 text-right">{crm ? r.ton.toLocaleString("vi-VN") : so(r.ton)}</td>
                    <td className="text-muted-foreground px-2 py-1.5 text-right">{so(r.dangGiao)}</td>
                    {!crm && (
                      <>
                        <td className="text-muted-foreground px-2 py-1.5 text-right">{so(r.tamGiu)}</td>
                        <td className="text-muted-foreground px-2 py-1.5 text-right">{so(r.loi)}</td>
                        <td className="text-muted-foreground px-2 py-1.5 text-right">{so(r.dangChuyen)}</td>
                      </>
                    )}
                    <td className={cn("px-2 py-1.5 text-right font-semibold", MUC[m].mau)}>{r.coTheBan.toLocaleString("vi-VN")}</td>
                    <td className="px-2 py-1.5 text-right">{so(r.ban30)}</td>
                    <td className={cn("px-2 py-1.5 text-right text-xs whitespace-nowrap", n != null && n < 7 && "font-semibold text-amber-600", r.coTheBan <= 0 && "text-destructive")}>
                      {r.coTheBan <= 0 ? "Hết" : n == null ? "—" : n > 365 ? "> 1 năm" : `${n} ngày`}
                    </td>
                    {xemTien && (
                      <td className="px-2 py-1 text-right whitespace-nowrap">
                        <OGiaVon
                          projectId={projectId}
                          nhanhId={r.nhanhId}
                          ten={r.name}
                          giaVon={r.giaVon}
                          giaVonNhanh={r.giaVonNhanh}
                          binhQuan={r.giaVonBq ? `Bình quân từ ${r.giaVonBq.tu.split("-").reverse().join("/")}: ${formatMoney(r.giaVonBq.giaTri)} ÷ ${r.giaVonBq.sl.toLocaleString("vi-VN")}` : null}
                          suaTay={r.giaVonSua ? `Sửa tay${r.giaVonSua.boi ? ` bởi ${r.giaVonSua.boi}` : ""} lúc ${formatDateTime(r.giaVonSua.luc)}` : null}
                        />
                      </td>
                    )}
                    {xemTien && <td className="px-2 py-1.5 text-right whitespace-nowrap">{r.giaVon && r.ton > 0 ? formatMoney(r.giaVon * r.ton) : "—"}</td>}
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">{r.giaBan != null ? formatMoney(r.giaBan) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <HienThem dangHien={soHien} tong={ds.length} href={(n) => href({ n: String(n) })} />
      <p className="text-muted-foreground text-xs">
        {crm
          ? "Tồn CRM cập nhật mỗi lần mở trang và 15 phút/lần (đơn mới đóng gói = xuất kho, đơn hoàn về, phiếu Nhanh mới). Có thể bán = tồn − đơn đang xử lý chưa đóng gói."
          : `Số tồn theo kho ${kq.depotId ?? "mặc định"} của cửa hàng Nhanh, đồng bộ 15 phút/lần${kq.capNhat ? ` (lần cuối ${formatDateTime(kq.capNhat)})` : ""}.`}{" "}
        Đủ bán = có thể bán ÷ tốc độ bán 30 ngày.
      </p>
    </>
  );
}

async function BangPhieu({ projectId, q, loai, xemTien, vaiTro }: { projectId: number; q: string; loai: "" | "nhap" | "xuat"; xemTien: boolean; vaiTro: string }) {
  const kq = await phieuKhoJob(projectId);
  if (!kq) {
    return <EmptyState icon={ArrowLeftRight} title="Job chưa cắm Nhanh" description="Chưa xem được phiếu xuất nhập kho." />;
  }
  const tuKhoa = q.toLowerCase();
  const timDuoc = kq.ds.filter(
    (p) =>
      q.length < 2 ||
      String(p.id).includes(q) ||
      (p.ghiChu ?? "").toLowerCase().includes(tuKhoa) ||
      (p.doiTac ?? "").toLowerCase().includes(tuKhoa) ||
      p.sanPham.some((x) => x.name.toLowerCase().includes(tuKhoa) || (x.code ?? "").toLowerCase().includes(tuKhoa)),
  );
  const nhap = timDuoc.filter((p) => p.type === 1);
  const xuat = timDuoc.filter((p) => p.type === 2);
  const ds = loai === "nhap" ? nhap : loai === "xuat" ? xuat : timDuoc;
  const sl = (a: typeof ds) => a.reduce((t, p) => t + p.sanPham.reduce((s, x) => s + x.sl, 0), 0);
  const href = (l: string) => `/kho?${new URLSearchParams({ tab: "phieu", ...(l ? { loai: l } : {}), ...(q ? { q } : {}) })}`;

  return (
    <>
      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={ArrowDownToLine} tone="green" accent label="Phiếu nhập" count={nhap.length} sub={`${sl(nhap).toLocaleString("vi-VN")} sản phẩm`} />
        <StatTile icon={ArrowUpFromLine} tone="amber" label="Phiếu xuất" count={xuat.length} sub={`${sl(xuat).toLocaleString("vi-VN")} sản phẩm`} />
        {xemTien ? (
          <>
            <StatTile icon={Wallet} label="Giá trị nhập" value={formatMoney(nhap.reduce((t, p) => t + p.tien, 0))} sub="31 ngày gần nhất" />
            <StatTile icon={Wallet} label="Giá trị xuất" value={formatMoney(xuat.reduce((t, p) => t + p.tien, 0))} sub="31 ngày gần nhất" />
          </>
        ) : null}
      </div>
      <form method="GET" className="hc-panel flex flex-wrap items-center gap-2 p-2.5">
        <input type="hidden" name="tab" value="phieu" />
        {loai && <input type="hidden" name="loai" value={loai} />}
        <Input name="q" defaultValue={q} placeholder="Mã phiếu / sản phẩm / ghi chú…" className="h-9 min-w-0 flex-1 pointer-coarse:h-11" />
        <Button type="submit" size="sm" className="pointer-coarse:h-11">
          <Search className="size-4" /> Tìm
        </Button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        <Link href={href("")} className={chip(!loai)}>
          Tất cả <span className="tabular-nums opacity-80">{timDuoc.length}</span>
        </Link>
        <Link href={href("nhap")} className={chip(loai === "nhap")}>
          Nhập kho <span className="tabular-nums opacity-80">{nhap.length}</span>
        </Link>
        <Link href={href("xuat")} className={chip(loai === "xuat")}>
          Xuất kho <span className="tabular-nums opacity-80">{xuat.length}</span>
        </Link>
      </div>
      {kq.loi && <p className="text-destructive text-sm">{kq.loi}</p>}
      {ds.length === 0 ? (
        <EmptyState icon={ArrowLeftRight} title="Không có phiếu" description="31 ngày gần nhất chưa có phiếu nào khớp bộ lọc." />
      ) : (
        <ul className="hc-panel divide-border/60 divide-y">
          {ds.map((p) => (
            <li key={p.id}>
              <details className="group">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm hover:bg-muted/40">
                  <span className="font-mono text-xs">#{p.id}</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs font-medium",
                      p.type === 1 ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200" : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
                    )}
                  >
                    {nhanPhieu(p.type, p.mode)}
                  </span>
                  <span className="tabular-nums">{p.luc ? formatDateTime(p.luc) : p.ngay}</span>
                  <span className="text-muted-foreground">
                    {p.sanPham.length} mã · {p.sanPham.reduce((t, x) => t + x.sl, 0).toLocaleString("vi-VN")} SP
                  </span>
                  {p.doiTac && <span className="text-muted-foreground truncate">· {p.doiTac}</span>}
                  <span className="text-muted-foreground ml-auto text-xs">{p.nguoiTao ?? ""}</span>
                  {xemTien && <span className="font-semibold tabular-nums">{formatMoney(p.tien)}</span>}
                </summary>
                <div className="space-y-2 px-3 pb-3 text-sm">
                  {p.ghiChu && <p className="text-muted-foreground text-xs whitespace-pre-wrap">Ghi chú: {p.ghiChu}</p>}
                  <table className="w-full text-sm">
                    <tbody className="tabular-nums">
                      {p.sanPham.map((x, i) => (
                        <tr key={i} className="border-border/60 border-t">
                          <td className="py-1 pr-2">
                            {x.name}
                            {x.code && <span className="text-muted-foreground ml-1.5 font-mono text-[11px]">{x.code}</span>}
                          </td>
                          <td className="py-1 pr-2 text-right">× {x.sl.toLocaleString("vi-VN")}</td>
                          {xemTien && <td className="text-muted-foreground py-1 pr-2 text-right">{formatMoney(x.gia)}</td>}
                          {xemTien && <td className="py-1 text-right">{formatMoney(x.tien)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      <p className="text-muted-foreground text-xs">
        Phiếu xuất nhập làm trên Nhanh (nhập nhà cung cấp, nhập hàng hoàn, chuyển kho…), 31 ngày gần nhất — giới hạn của
        Nhanh. Hàng xuất theo đơn bán xem ở bảng “Xuất bán (đơn hàng)”.
      </p>
      <SoNhapCrm projectId={projectId} laAdmin={vaiTro === "admin"} />
    </>
  );
}

/** Sổ nhập / điều chỉnh tồn CRM từ mốc reset (phiếu Nhanh đã cộng + nhập tay). */
/** TỒN ĐẦU + PHIẾU NHẬP (05/11/2026, lib/kho-nhap-dau.ts). */
async function BangNhapDau({ projectId, xemTien, laAdmin, loc }: { projectId: number; xemTien: boolean; laAdmin: boolean; loc: KyBaoCao & { q: string } }) {
  const ch = await cuaHangCuaJob(projectId);
  const moc = ch ? await layMocKho(ch.khoa) : null;
  if (!ch || !moc) {
    return <EmptyState icon={PackageSearch} title="Cửa hàng chưa có mốc tồn kho" description="Admin bấm Reset tồn về 0 ở tab Tồn kho trước khi nhập tồn đầu." />;
  }
  const kyPhieu = resolvePeriod(loc.period ?? "year", loc.from, loc.to);
  const [tonDau, phieu, sp, phieuNhanh] = await Promise.all([
    dsTonDau(ch.khoa),
    // Danh sách chứng từ nhập (10/11/2026, như phần mềm kế toán): mặc định đầu năm tới nay.
    dsPhieuNhap(ch.khoa, { tu: vnDateString(kyPhieu.from), den: vnDateString(kyPhieu.to), q: loc.q }),
    db
      .select({ nhanhId: nhanhProducts.nhanhId, ten: nhanhProducts.name, ma: nhanhProducts.code })
      .from(nhanhProducts)
      .where(and(eq(nhanhProducts.businessId, ch.khoa), eq(nhanhProducts.active, true)))
      .orderBy(asc(nhanhProducts.name)),
    phieuNhanhCanXem(ch.khoa),
  ]);
  const mocNgay = vnDateString(new Date(moc.mocLuc));
  const homNay = vnDateString();
  return (
    <>
      <div className="hc-panel flex flex-wrap items-center gap-2 p-2.5 text-sm">
        <span className="min-w-0 flex-1">
          <b>Tồn đầu theo ngày:</b> chọn được ngày trước, ví dụ tồn ngày 1/11 mà 5/11 mới nhập. Tồn = số tồn đầu + nhập từ ngày đó − đơn đóng gói từ ngày đó. Mã chưa nhập vẫn tính như hiện tại.{xemTien ? " Giá vốn = tổng giá trị ÷ tổng số lượng của tồn đầu và phiếu nhập có tiền, áp dụng cho đơn từ ngày đó." : ""}
        </span>
        <NhapFileKho projectId={projectId} laAdmin={laAdmin} cheDoCo="ton_dau" mocNgay={mocNgay} homNay={homNay} />
      </div>
      {phieuNhanh.length > 0 && (
        <section className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <p className="flex items-start gap-2 font-medium">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
            Có {phieuNhanh.length} dòng nhập từ phiếu Nhanh từ 05/11/2026: đã cộng số lượng nhưng không có giá nên không vào giá vốn. Kiểm tra xem có bị lập trùng với phiếu CRM không.
          </p>
          <ul className="text-muted-foreground space-y-0.5 pl-6 text-xs">
            {phieuNhanh.map((p) => (
              <li key={p.nguonId}>
                {formatDateTime(p.luc)} · {p.ten ?? "Mã không còn trong danh mục"} × {p.sl.toLocaleString("vi-VN")}
                {p.ghiChu ? ` · ${p.ghiChu}` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
      <TonDauPanel projectId={projectId} ds={tonDau.map((d) => ({ ...d, giaTri: xemTien ? d.giaTri : 0 }))} sanPham={sp} xemTien={xemTien} laAdmin={laAdmin} mocNgay={mocNgay} homNay={homNay} />
      <PhieuNhapPanel
        projectId={projectId}
        // Ẩn bằng KHÔNG gửi xuống trình duyệt: số tiền chỉ admin thấy.
        ds={phieu.map((p) => (xemTien ? p : { ...p, tongTien: 0, tienCk: 0, giaTri: 0, dong: p.dong.map((d) => ({ ...d, donGia: 0, tyLeCk: 0, tienCk: 0, giaTri: 0 })) }))}
        sanPham={sp}
        xemTien={xemTien}
        laAdmin={laAdmin}
        mocNgay={mocNgay}
        homNay={homNay}
        boLoc={
          <div className="flex flex-wrap items-end gap-3">
            <PeriodFilter period={kyPhieu.key} from={loc.from} to={loc.to} giuThem={{ tab: "nhap", q: loc.q || undefined }} />
            <form method="GET" className="flex items-end gap-2">
              <input type="hidden" name="tab" value="nhap" />
              {Object.entries(thamSoKy({ period: loc.period ?? "year", from: loc.from, to: loc.to })).map(([k, v]) => (
                <input key={k} type="hidden" name={k} value={v} />
              ))}
              <Input name="q" defaultValue={loc.q} placeholder="Số phiếu, NCC, diễn giải, mã hàng" className="h-9 w-64 pointer-coarse:h-11" />
              <Button type="submit" size="sm" variant="outline" className="h-9 pointer-coarse:h-11">
                <Search className="size-4" /> Tìm
              </Button>
            </form>
            <span className="text-muted-foreground pb-2 text-xs">{kyPhieu.label}: {ngayVnTu(kyPhieu.from)} – {ngayVnTu(kyPhieu.to)}</span>
          </div>
        }
      />
    </>
  );
}

async function SoNhapCrm({ projectId, laAdmin }: { projectId: number; laAdmin: boolean }) {
  const ch = await cuaHangCuaJob(projectId);
  const moc = ch ? await layMocKho(ch.khoa) : null;
  if (!ch || !moc) return null;
  const ds = await dsButToan(ch.khoa, moc.mocLuc);
  return (
    <section className="hc-panel p-3">
      <h2 className="font-heading mb-2 text-sm font-semibold">Sổ nhập kho CRM · từ mốc {formatDateTime(moc.mocLuc)}</h2>
      {ds.length === 0 ? (
        <p className="text-muted-foreground text-sm">Chưa có lần nhập nào từ mốc.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground border-b text-left text-xs">
              <tr>
                <th className="py-1.5 pr-2 font-medium">Lúc</th>
                <th className="py-1.5 pr-2 font-medium">Sản phẩm</th>
                <th className="py-1.5 pr-2 text-right font-medium">SL</th>
                <th className="py-1.5 pr-2 font-medium">Nguồn</th>
                <th className="py-1.5 pr-2 font-medium">Ghi chú</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {ds.map((x) => (
                <tr key={x.id} className="border-border/60 border-b last:border-0">
                  <td className="py-1.5 pr-2 text-xs whitespace-nowrap tabular-nums">{formatDateTime(x.luc)}</td>
                  <td className="py-1.5 pr-2">
                    {x.ten ?? `SP #${x.pid}`}
                    {x.ma && <span className="text-muted-foreground ml-1.5 font-mono text-[11px]">{x.ma}</span>}
                  </td>
                  <td className={cn("py-1.5 pr-2 text-right font-semibold tabular-nums", x.sl < 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-300")}>
                    {x.sl > 0 ? "+" : ""}
                    {x.sl.toLocaleString("vi-VN")}
                  </td>
                  <td className="text-muted-foreground py-1.5 pr-2 text-xs">{x.loai === "phieu_crm" ? `Phiếu nhập CRM${x.boi ? ` · ${x.boi}` : ""}` : x.loai === "tay" ? `Nhập tay${x.boi ? ` · ${x.boi}` : ""}` : x.loai === "mo_thung" ? `Mở thùng${x.boi ? ` · ${x.boi}` : ""}` : x.loai === "hoan" ? `Hàng hoàn${x.boi ? ` · ${x.boi}` : ""}` : "Phiếu Nhanh"}</td>
                  <td className="text-muted-foreground py-1.5 pr-2 text-xs">{x.ghiChu ?? ""}</td>
                  <td className="py-1.5 text-right">
                    {laAdmin && x.loai === "tay" && <NutXoaNhap projectId={projectId} id={x.id} moTa={`${x.sl > 0 ? "+" : ""}${x.sl} ${x.ten ?? ""}`} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function chip(dang: boolean) {
  return `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium pointer-coarse:min-h-11 ${
    dang ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
  }`;
}

/** TAB HÀNG HOÀN (02/11/2026, lib/kho-hoan.ts): chờ nhận (kho kiểm tốt / lỗi / thiếu) · đang hoàn về · đã nhận 30 ngày. */
async function BangHoan({ projectId, khoa, hoan, anKhach }: { projectId: number; khoa: string; hoan: { choNhan: DonHoan[]; dangVe: DonHoan[] }; anKhach: boolean }) {
  const daNhan = await dsDaNhanHoan(khoa);
  const dongDon = (d: DonHoan, nguong: number, nut: boolean) => (
    <li key={`${d.nguon}:${d.donId}`} className="flex flex-wrap items-start gap-x-3 gap-y-1.5 px-3 py-2.5 sm:flex-nowrap">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 text-sm">
          <b className="font-mono">{d.maDon}</b>
          <span className="bg-muted rounded px-1.5 text-[11px]">{tenTrangThaiNhanh(d.maTrangThai) ?? "—"}</span>
          <span className={cn("text-xs tabular-nums", d.soNgay > nguong ? "font-semibold text-rose-600" : "text-muted-foreground")}>
            {d.soNgay} ngày{d.soNgay > nguong ? " — quá hạn" : ""}
          </span>
        </p>
        {!anKhach && (d.khach || d.sdt) && <p className="text-muted-foreground text-xs">{[d.khach, d.sdt].filter(Boolean).join(" · ")}</p>}
        <p className="text-xs">{d.dong.map((x) => `${x.ten} ×${x.sl}`).join(" · ") || "—"}</p>
      </div>
      {nut && <NutNhanHoan projectId={projectId} nguon={d.nguon} donId={d.donId} maDon={d.maDon} dong={d.dong.map((x) => ({ pid: x.pid, ten: x.ten, sl: x.sl }))} />}
    </li>
  );
  return (
    <div className="space-y-3">
      <p className="hc-panel text-muted-foreground p-2.5 text-sm">
        Hàng đã đóng gói là xuất kho. Huỷ trước khi giao bên vận chuyển → tự cộng lại. Hàng <b>hoàn về</b> (Đã chuyển hoàn,
        hãng vận chuyển huỷ) → kho kiểm rồi bấm <b>Nhận hàng</b> mới cộng: hàng tốt nhập lại, hàng lỗi không cộng, thiếu ghi để đòi.
      </p>
      <section className="hc-panel">
        <h2 className="font-heading flex items-center gap-1.5 border-b px-3 py-2 text-sm">
          <Undo2 className="size-4" aria-hidden /> Chờ nhận hàng hoàn <span className="text-muted-foreground font-normal">({hoan.choNhan.length} đơn · nhắc khi quá 3 ngày)</span>
        </h2>
        {hoan.choNhan.length ? <ul className="divide-y">{hoan.choNhan.map((d) => dongDon(d, 3, true))}</ul> : <p className="text-muted-foreground p-3 text-sm">Không có đơn nào chờ nhận.</p>}
      </section>
      <section className="hc-panel">
        <h2 className="font-heading flex items-center gap-1.5 border-b px-3 py-2 text-sm">
          <Truck className="size-4" aria-hidden /> Đang hoàn về <span className="text-muted-foreground font-normal">({hoan.dangVe.length} đơn · vẫn trừ kho · nhắc khi quá 7 ngày — hỏi bên vận chuyển)</span>
        </h2>
        {hoan.dangVe.length ? <ul className="divide-y">{hoan.dangVe.map((d) => dongDon(d, 7, false))}</ul> : <p className="text-muted-foreground p-3 text-sm">Không có đơn đang hoàn.</p>}
      </section>
      <section className="hc-panel">
        <h2 className="font-heading border-b px-3 py-2 text-sm">Đã nhận 30 ngày gần đây</h2>
        {daNhan.length === 0 ? (
          <p className="text-muted-foreground p-3 text-sm">Chưa nhận đơn hoàn nào.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-muted-foreground border-b text-left text-xs">
                <tr>
                  <th className="px-3 py-1.5 font-medium">Đơn · sản phẩm</th>
                  <th className="px-2 py-1.5 text-right font-medium">Trên đơn</th>
                  <th className="px-2 py-1.5 text-right font-medium">Nhập lại</th>
                  <th className="px-2 py-1.5 text-right font-medium">Lỗi</th>
                  <th className="px-2 py-1.5 text-right font-medium">Thiếu</th>
                  <th className="px-3 py-1.5 font-medium">Người nhận · lúc</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {daNhan.map((x, i) => (
                  <tr key={i} className="border-border/60 border-b last:border-0">
                    <td className="px-3 py-1.5">
                      <span className="font-mono text-xs">{x.maDon}</span> · {x.ten}
                      {x.ghiChu && <span className="text-muted-foreground block text-xs">{x.ghiChu}</span>}
                    </td>
                    <td className="px-2 py-1.5 text-right">{x.slTra}</td>
                    <td className="px-2 py-1.5 text-right font-semibold text-emerald-700">{x.slNhap}</td>
                    <td className={cn("px-2 py-1.5 text-right", x.slLoi && "font-semibold text-rose-600")}>{x.slLoi || "—"}</td>
                    <td className={cn("px-2 py-1.5 text-right", x.slThieu && "font-semibold text-amber-700")}>{x.slThieu || "—"}</td>
                    <td className="text-muted-foreground px-3 py-1.5 text-xs">{x.boi ?? "—"} · {formatDateTime(x.luc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
