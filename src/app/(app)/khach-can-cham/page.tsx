import Link from "next/link";
import { ArrowBigUpDash, CalendarClock, Crown, HeartPulse, ShoppingBag } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getNguoiNhanChia, getSelectedProject, requireRolePage } from "@/lib/scope";
import { laChamChung } from "@/lib/cham-chung";
import { dsKhachNhac, type KhachNhac } from "@/lib/nhac-cham-hang";
import { docNguong } from "@/lib/nhac-cham-hang-thuan";
import { formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { StatTile } from "@/components/stat-tile";
import { HangThanhVienBadge } from "@/components/hang-thanh-vien-badge";
import { CallButton } from "@/components/call-button";
import { docSoHien, HienThem } from "@/components/hien-them";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export const metadata = { title: "Khách hạng cần chăm · Hương Chất Kids - CRM" };

/**
 * KHÁCH HẠNG CẦN CHĂM (29/11/2026, lib/nhac-cham-hang*.ts). Chủ: "nhắc nhở các bạn được phân
 * chia cho khách đó, các khách hạng bạc trở lên lâu ngày chưa mua, chưa chăm, các khách nào
 * chỉ cần còn thiếu bao nhiêu tiền để thăng hạng".
 * Nhân viên: khách mình phụ trách (job chăm chung: + khách chưa ai phụ trách). Admin/QL: cả
 * job, lọc theo người (`?nv=` id | "chua"). Mỗi sáng 8h có thông báo đẩy (thong-bao/quet.ts).
 */
const TAB = [
  { k: "tat", ten: "Tất cả", Icon: Crown },
  { k: "mua", ten: "Lâu chưa mua", Icon: ShoppingBag },
  { k: "cham", ten: "Lâu chưa chăm", Icon: HeartPulse },
  { k: "hang", ten: "Sắp lên hạng", Icon: ArrowBigUpDash },
] as const;
type Tab = (typeof TAB)[number]["k"];

export default async function KhachCanChamPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; mua?: string; cham?: string; nv?: string; n?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale", "resale", "cskh", "sale_page"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const nguong = docNguong(sp);
  // + tài khoản bật "xem tất cả khách" (users.xem_tat_ca_khach, 06/12/2026) xem cả job như quản lý.
  const quanLy = user.role === "admin" || user.role === "ql" || user.xemTatCaKhach;
  const chung = await laChamChung(project.id);

  const [tatCa, nhanVien] = await Promise.all([
    dsKhachNhac(project.id, nguong, quanLy ? {} : { chiCua: user.id, kemChuaAi: chung }),
    quanLy ? getNguoiNhanChia(project.id) : Promise.resolve([]),
  ]);
  const nv = quanLy ? sp.nv : undefined;
  const theoNguoi = tatCa.filter((k) =>
    nv === "chua" ? k.nguoiPhuTrach == null : nv && /^\d+$/.test(nv) ? k.nguoiPhuTrach === Number(nv) : true,
  );

  const tab: Tab = TAB.some((t) => t.k === sp.tab) ? (sp.tab as Tab) : "tat";
  const dem = {
    tat: theoNguoi.length,
    mua: theoNguoi.filter((k) => k.lauChuaMua).length,
    cham: theoNguoi.filter((k) => k.lauChuaCham).length,
    hang: theoNguoi.filter((k) => k.sapLenHang).length,
  };
  const ds = sapXep(
    theoNguoi.filter((k) => (tab === "mua" ? k.lauChuaMua : tab === "cham" ? k.lauChuaCham : tab === "hang" ? k.sapLenHang : true)),
    tab,
  );
  const soHien = docSoHien(sp.n);

  const href = (doi: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    const gop = { tab, mua: sp.mua, cham: sp.cham, nv, ...doi };
    for (const [k, v] of Object.entries(gop)) if (v && !(k === "tab" && v === "tat")) q.set(k, v);
    const s = q.toString();
    return `/khach-can-cham${s ? `?${s}` : ""}`;
  };

  return (
    <div className="space-y-3">
      <PageHeader
        icon={Crown}
        title="Khách hạng cần chăm"
        description={`${project.name} · khách hạng thành viên ${quanLy ? "cả job" : chung ? "của bạn + chưa ai phụ trách" : "bạn phụ trách"}`}
      />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatTile icon={Crown} label="Cần chú ý" value={dem.tat.toLocaleString("vi-VN")} sub="khách" />
        <StatTile icon={ShoppingBag} tone="amber" label="Lâu chưa mua" value={dem.mua.toLocaleString("vi-VN")} sub={`≥ ${nguong.ngayMua} ngày`} />
        <StatTile icon={HeartPulse} tone="red" label="Lâu chưa chăm" value={dem.cham.toLocaleString("vi-VN")} sub={`≥ ${nguong.ngayCham} ngày / chưa từng`} />
        <StatTile icon={ArrowBigUpDash} tone="green" label="Sắp lên hạng" value={dem.hang.toLocaleString("vi-VN")} sub="thiếu ≤ 20% mốc hạng kế" />
      </div>

      <div className="flex flex-wrap gap-1.5 text-xs">
        {TAB.map((t) => (
          <Link
            key={t.k}
            href={href({ tab: t.k, n: undefined })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium pointer-coarse:min-h-11",
              tab === t.k ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted/50",
            )}
          >
            <t.Icon className="size-3.5" aria-hidden />
            {t.ten} ({dem[t.k].toLocaleString("vi-VN")})
          </Link>
        ))}
      </div>

      <form method="GET" className="flex flex-wrap items-end gap-2 text-sm">
        <input type="hidden" name="tab" value={tab} />
        <label className="grid gap-1">
          <span className="text-muted-foreground text-xs">Chưa mua từ (ngày)</span>
          <Input name="mua" type="number" min={1} max={365} defaultValue={nguong.ngayMua} className="h-9 w-24 pointer-coarse:h-11" />
        </label>
        <label className="grid gap-1">
          <span className="text-muted-foreground text-xs">Chưa chăm từ (ngày)</span>
          <Input name="cham" type="number" min={1} max={180} defaultValue={nguong.ngayCham} className="h-9 w-24 pointer-coarse:h-11" />
        </label>
        {quanLy && (
          <label className="grid gap-1">
            <span className="text-muted-foreground text-xs">Người phụ trách</span>
            <select
              name="nv"
              defaultValue={nv ?? ""}
              className="border-input bg-card h-9 rounded-md border px-2 text-sm pointer-coarse:h-11"
            >
              <option value="">Tất cả</option>
              <option value="chua">Chưa ai phụ trách</option>
              {nhanVien.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.displayName}
                </option>
              ))}
            </select>
          </label>
        )}
        <Button type="submit" size="sm" variant="outline" className="pointer-coarse:h-11">
          Lọc
        </Button>
      </form>

      {ds.length === 0 ? (
        <EmptyState icon={Crown} title="Không có khách cần nhắc" description="Khách hạng thành viên đều đang được chăm đều." />
      ) : (
        <>
          <div className="hc-panel overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="text-muted-foreground text-left text-xs">
                <tr>
                  <th className="p-2 font-medium">Khách</th>
                  <th className="p-2 font-medium">Hạng</th>
                  <th className="p-2 text-right font-medium">Tổng đã mua</th>
                  <th className="p-2 font-medium">Mua gần nhất</th>
                  <th className="p-2 font-medium">Chăm gần nhất</th>
                  <th className="p-2 font-medium">Để lên hạng</th>
                  {quanLy && <th className="p-2 font-medium">Phụ trách</th>}
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {ds.slice(0, soHien).map((k) => (
                  <Dong key={k.leadId} k={k} quanLy={quanLy} cuaToi={user.role === "admin" || user.role === "ql" || k.nguoiPhuTrach === user.id} nguong={nguong} />
                ))}
              </tbody>
            </table>
          </div>
          <HienThem dangHien={soHien} tong={ds.length} href={(n) => href({ n: String(n) })} />
        </>
      )}
    </div>
  );
}

function sapXep(ds: KhachNhac[], tab: Tab): KhachNhac[] {
  const v = [...ds];
  if (tab === "mua") return v.sort((a, b) => (b.soNgayMua ?? 0) - (a.soNgayMua ?? 0));
  if (tab === "cham") return v.sort((a, b) => (b.soNgayCham ?? 1e9) - (a.soNgayCham ?? 1e9));
  if (tab === "hang") return v.sort((a, b) => (a.lenHang?.thieu ?? 1e15) - (b.lenHang?.thieu ?? 1e15));
  return v.sort((a, b) => b.tongMua - a.tongMua);
}

function Dong({
  k,
  quanLy,
  cuaToi,
  nguong,
}: {
  k: KhachNhac;
  quanLy: boolean;
  cuaToi: boolean;
  nguong: { ngayMua: number; ngayCham: number };
}) {
  return (
    <tr className="border-border/60 border-t align-top">
      <td className="p-2">
        <Link href={`/khach-hang/${k.leadId}`} className="text-primary font-medium hover:underline">
          {k.ten}
        </Link>
      </td>
      <td className="p-2">
        {k.hang ? <HangThanhVienBadge tongMua={k.tongMua} ghiDe={k.ghiDe} /> : <span className="text-muted-foreground text-xs">Chưa có hạng</span>}
      </td>
      <td className="p-2 text-right">{formatMoney(k.tongMua)}</td>
      <td className={cn("p-2 text-xs", k.lauChuaMua && "font-semibold text-amber-600 dark:text-amber-300")}>
        {k.soNgayMua == null ? "—" : `${k.soNgayMua} ngày trước`}
        {k.lauChuaMua && k.soNgayMua != null && k.soNgayMua >= nguong.ngayMua * 2 && " · nguy cơ mất khách"}
      </td>
      <td className={cn("p-2 text-xs", k.lauChuaCham && "font-semibold text-rose-600 dark:text-rose-300")}>
        <span className="inline-flex items-center gap-1">
          <CalendarClock className="size-3.5" aria-hidden />
          {k.soNgayCham == null ? "Chưa từng chăm" : `${k.soNgayCham} ngày trước`}
        </span>
      </td>
      <td className={cn("p-2 text-xs", k.sapLenHang && "font-semibold text-emerald-600 dark:text-emerald-300")}>
        {k.lenHang ? `Thiếu ${formatMoney(k.lenHang.thieu)} → ${k.lenHang.hang.ten}` : "Hạng cao nhất"}
      </td>
      {quanLy && <td className="text-muted-foreground p-2 text-xs">{k.tenPhuTrach ?? "Chưa ai"}</td>}
      <td className="p-2 text-right">
        {cuaToi && <CallButton leadId={k.leadId} phone={k.sdt} size="sm" variant="outline" />}
      </td>
    </tr>
  );
}
