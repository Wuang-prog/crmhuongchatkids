import Link from "next/link";
import { sql } from "drizzle-orm";
import { CalendarClock, HeartHandshake, HeartPulse, Search, UserRoundX, Users } from "lucide-react";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { getNguoiNhanChia, getSelectedProject, requireRolePage } from "@/lib/scope";
import { canSeeWholesale } from "@/lib/wholesale";
import { formatDate, formatMoney, vnEndOfToday } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StatusBadge, type LeadStatusValue } from "@/lib/status-meta";
import {
  docThamSoChia,
  linkChia,
  MOI_TRANG_CHIA,
  NGAY_LAU_CHUA_CHAM,
  type LocChia,
  type XepChia,
} from "@/lib/khach-duoc-chia-thuan";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { StatTile } from "@/components/stat-tile";
import { CallButton } from "@/components/call-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const metadata = { title: "Khách được chia · Hương Chất Kids - CRM" };

/**
 * KHÁCH ĐƯỢC CHIA (02/12/2026 — chủ: "các bạn resale, CSKH nhìn thấy được danh sách TẤT CẢ khách được chia để chăm
 * sóc"). Màn /my (Chăm sóc) chỉ tải tối đa 300 thẻ, trong khi người chăm giữ tới ~900 khách (đo 02/12: Vân Hà 892,
 * Hồng Chúc 785, Ánh Ngọc 666, Bùi Thương Huyền 602, Phan Hải 570) → phần còn lại không thấy. Trang này: bảng ĐỦ,
 * phân trang 50/trang, tìm tên/SĐT, lọc (chưa từng chăm / lâu chưa chăm / đến hẹn / tháng được chia), sắp xếp.
 * "Được chia" = `leads.resale_user_id` (QL/admin chia ở /resale). Nhân viên chỉ thấy khách của mình; admin/QL chọn
 * người (`?nv=`) hoặc "chưa chia" (hàng chờ chốt/lên đơn). Bỏ khách ẩn / đã gộp / kho loại / sỉ (như /my).
 */
const LOAI_CHAM = sql`('goi', 'note', 'cham_soc', 'tai_mua', 'len_don')`;

export default async function KhachDuocChiaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "resale", "cskh", "sale", "sale_page"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const ts = docThamSoChia(await searchParams);
  const quanLy = user.role === "admin" || user.role === "ql";
  const nhanVien = quanLy ? await getNguoiNhanChia(project.id) : [];

  // ── Phạm vi ──
  const dkNguoi = !quanLy
    ? sql`l.resale_user_id = ${user.id}`
    : ts.nv === "chua"
      ? sql`l.resale_user_id is null and l.status in ('chot', 'len_don')`
      : ts.nv
        ? sql`l.resale_user_id = ${Number(ts.nv)}`
        : sql`l.resale_user_id is not null`;
  const dkSi = canSeeWholesale(user) ? sql`` : sql` and coalesce(l.wholesale, false) = false`;
  const so = ts.q.replace(/\D/g, "");
  const dkTim = ts.q
    ? so.length >= 4
      ? sql` and regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g') like ${"%" + so.slice(-9) + "%"}`
      : sql` and l.name ilike ${"%" + ts.q + "%"}`
    : sql``;
  const dkThang = ts.thang
    ? sql` and to_char(l.resale_assigned_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM') = ${ts.thang}`
    : sql``;
  const cuoiHomNay = vnEndOfToday();
  const nguong = sql`now() - make_interval(days => ${NGAY_LAU_CHUA_CHAM})`;

  const ds = sql`
    ds as (
      select l.id, l.name, l.phone, l.status::text as status, l.resale_assigned_at, l.delivered_at, l.resale_next_at,
             coalesce(l.tong_mua, 0)::float8 as tong_mua, l.resale_user_id,
             (select max(a.created_at) from lead_activities a
               where a.lead_id = l.id and a.user_id is not null and a.type::text in ${LOAI_CHAM}) as cham_cuoi,
             (select count(*)::int from lead_activities a
               where a.lead_id = l.id and a.user_id is not null and a.type::text in ${LOAI_CHAM}) as so_cham
      from leads l
      where l.project_id = ${project.id} and ${dkNguoi}
        and l.an_luc is null and l.gop_vao is null and l.kho_loai_luc is null${dkSi}${dkTim}${dkThang}
    )`;
  const dkLoc = (loc: LocChia) =>
    loc === "chua_cham"
      ? sql`cham_cuoi is null`
      : loc === "lau"
        ? sql`cham_cuoi is not null and cham_cuoi < ${nguong}`
        : loc === "hen"
          ? sql`resale_next_at is not null and resale_next_at <= ${cuoiHomNay}`
          : sql`true`;
  const XEP: Record<XepChia, ReturnType<typeof sql>> = {
    moi: sql`resale_assigned_at desc nulls last, id desc`,
    lau: sql`cham_cuoi asc nulls first, id`,
    mua: sql`tong_mua desc, id`,
    ten: sql`name asc, id`,
  };

  const [demR, dongR, thangR] = await Promise.all([
    db.execute<{ tong: number; chua: number; lau: number; hen: number }>(sql`
      with ${ds}
      select count(*)::int as tong,
             count(*) filter (where cham_cuoi is null)::int as chua,
             count(*) filter (where cham_cuoi is not null and cham_cuoi < ${nguong})::int as lau,
             count(*) filter (where resale_next_at is not null and resale_next_at <= ${cuoiHomNay})::int as hen
      from ds`),
    db.execute<{
      id: number;
      name: string | null;
      phone: string | null;
      status: string;
      resale_assigned_at: string | null;
      delivered_at: string | null;
      resale_next_at: string | null;
      tong_mua: number;
      resale_user_id: number | null;
      cham_cuoi: string | null;
      so_cham: number;
      so_ngay_cham: number | null;
      den_hen: boolean;
    }>(sql`
      with ${ds}
      select *, floor(extract(epoch from now() - cham_cuoi) / 86400)::int as so_ngay_cham,
             (resale_next_at is not null and resale_next_at <= ${cuoiHomNay}) as den_hen
      from ds where ${dkLoc(ts.loc)}
      order by ${XEP[ts.xep]}
      limit ${MOI_TRANG_CHIA} offset ${(ts.trang - 1) * MOI_TRANG_CHIA}`),
    // Tháng được chia (để chọn đợt) — theo phạm vi người, không theo ô tìm / tháng đang chọn.
    db.execute<{ thang: string; n: number }>(sql`
      select to_char(l.resale_assigned_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM') as thang, count(*)::int as n
      from leads l
      where l.project_id = ${project.id} and ${dkNguoi} and l.resale_assigned_at is not null
        and l.an_luc is null and l.gop_vao is null and l.kho_loai_luc is null${dkSi}
      group by 1 order by 1 desc limit 24`),
  ]);
  const dem = demR.rows[0] ?? { tong: 0, chua: 0, lau: 0, hen: 0 };
  const tongLoc = ts.loc === "chua_cham" ? dem.chua : ts.loc === "lau" ? dem.lau : ts.loc === "hen" ? dem.hen : dem.tong;
  const soTrang = Math.max(1, Math.ceil(tongLoc / MOI_TRANG_CHIA));
  const tenNv = new Map(nhanVien.map((u) => [u.id, u.displayName]));

  const CHIP: { loc: LocChia; ten: string; n: number }[] = [
    { loc: "", ten: "Tất cả", n: dem.tong },
    { loc: "chua_cham", ten: "Chưa từng chăm", n: dem.chua },
    { loc: "lau", ten: `Lâu chưa chăm (>${NGAY_LAU_CHUA_CHAM} ngày)`, n: dem.lau },
    { loc: "hen", ten: "Đến hẹn chăm", n: dem.hen },
  ];
  const XEP_TEN: { xep: XepChia; ten: string }[] = [
    { xep: "moi", ten: "Mới được chia" },
    { xep: "lau", ten: "Lâu chưa chăm nhất" },
    { xep: "mua", ten: "Mua nhiều nhất" },
    { xep: "ten", ten: "Tên A→Z" },
  ];
  const chip = (on: boolean) =>
    cn(
      "inline-flex items-center rounded-md border px-2.5 py-1.5 text-xs font-medium pointer-coarse:min-h-11",
      on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted/50",
    );

  return (
    <div className="space-y-3">
      <PageHeader
        icon={HeartHandshake}
        title="Khách được chia"
        description={`${project.name} · ${
          quanLy
            ? ts.nv === "chua"
              ? "khách chốt / lên đơn chưa chia cho ai"
              : ts.nv
                ? `khách chia cho ${tenNv.get(Number(ts.nv)) ?? "nhân viên"}`
                : "mọi khách đã chia"
            : "toàn bộ khách được chia cho bạn chăm sóc"
        }`}
      />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatTile icon={Users} label="Được chia" value={dem.tong.toLocaleString("vi-VN")} sub="khách" />
        <StatTile icon={UserRoundX} tone="red" label="Chưa từng chăm" value={dem.chua.toLocaleString("vi-VN")} sub="chưa gọi / ghi chú lần nào" />
        <StatTile icon={HeartPulse} tone="amber" label="Lâu chưa chăm" value={dem.lau.toLocaleString("vi-VN")} sub={`> ${NGAY_LAU_CHUA_CHAM} ngày`} />
        <StatTile icon={CalendarClock} tone="green" label="Đến hẹn chăm" value={dem.hen.toLocaleString("vi-VN")} sub="hẹn tới hôm nay" />
      </div>

      <form method="GET" className="flex flex-wrap items-end gap-2 text-sm">
        {ts.loc && <input type="hidden" name="loc" value={ts.loc} />}
        {ts.xep !== "moi" && <input type="hidden" name="xep" value={ts.xep} />}
        <label className="grid min-w-[12rem] flex-1 gap-1 sm:max-w-xs">
          <span className="text-muted-foreground text-xs">Tìm tên hoặc SĐT</span>
          <span className="relative">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" aria-hidden />
            <Input name="q" defaultValue={ts.q} placeholder="VD: Lan hoặc 0912…" className="h-9 pl-8 pointer-coarse:h-11" />
          </span>
        </label>
        <label className="grid gap-1">
          <span className="text-muted-foreground text-xs">Tháng được chia</span>
          <select name="thang" defaultValue={ts.thang} className="border-input bg-card h-9 rounded-md border px-2 text-sm pointer-coarse:h-11">
            <option value="">Mọi tháng</option>
            {thangR.rows.map((t) => (
              <option key={t.thang} value={t.thang}>
                {t.thang.slice(5)}/{t.thang.slice(0, 4)} ({t.n.toLocaleString("vi-VN")})
              </option>
            ))}
          </select>
        </label>
        {quanLy && (
          <label className="grid gap-1">
            <span className="text-muted-foreground text-xs">Người được chia</span>
            <select name="nv" defaultValue={ts.nv} className="border-input bg-card h-9 rounded-md border px-2 text-sm pointer-coarse:h-11">
              <option value="">Tất cả nhân viên</option>
              <option value="chua">Chưa chia cho ai</option>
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
        {(ts.q || ts.thang || ts.nv || ts.loc) && (
          <Link href="/khach-duoc-chia" className="text-muted-foreground px-2 py-1.5 text-xs font-semibold hover:underline">
            Xoá lọc
          </Link>
        )}
      </form>

      <div className="flex flex-wrap items-center gap-1.5">
        {CHIP.map((c) => (
          <Link key={c.loc || "tat"} href={linkChia(ts, { loc: c.loc })} className={chip(ts.loc === c.loc)}>
            {c.ten} ({c.n.toLocaleString("vi-VN")})
          </Link>
        ))}
        <span className="text-muted-foreground ml-2 text-xs">Sắp xếp:</span>
        {XEP_TEN.map((x) => (
          <Link key={x.xep} href={linkChia(ts, { xep: x.xep })} className={chip(ts.xep === x.xep)}>
            {x.ten}
          </Link>
        ))}
      </div>

      {dongR.rows.length === 0 ? (
        <EmptyState
          icon={HeartHandshake}
          title="Không có khách nào"
          description={dem.tong ? "Không khách nào khớp bộ lọc." : "Chưa có khách nào được chia ở job này."}
        />
      ) : (
        <>
          <div className="hc-panel overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="text-muted-foreground text-left text-xs">
                <tr>
                  <th className="p-2 font-medium">Khách</th>
                  <th className="p-2 font-medium">Trạng thái</th>
                  <th className="p-2 font-medium">Ngày được chia</th>
                  <th className="p-2 font-medium">Nhận hàng</th>
                  <th className="p-2 text-right font-medium">Tổng mua</th>
                  <th className="p-2 font-medium">Chăm gần nhất</th>
                  <th className="p-2 font-medium">Hẹn chăm</th>
                  {quanLy && !ts.nv && <th className="p-2 font-medium">Người được chia</th>}
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {dongR.rows.map((k) => {
                  const ngay = k.so_ngay_cham;
                  const denHen = k.den_hen;
                  return (
                    <tr key={k.id} className="border-border/60 border-t align-top">
                      <td className="p-2">
                        <Link href={`/lead/${k.id}`} className="text-primary font-medium hover:underline">
                          {k.name || "Khách"}
                        </Link>
                      </td>
                      <td className="p-2">
                        <StatusBadge status={k.status as LeadStatusValue} />
                      </td>
                      <td className="p-2 text-xs">{k.resale_assigned_at ? formatDate(k.resale_assigned_at) : "—"}</td>
                      <td className="p-2 text-xs">{k.delivered_at ? formatDate(k.delivered_at) : "—"}</td>
                      <td className="p-2 text-right">{k.tong_mua > 0 ? formatMoney(k.tong_mua) : "—"}</td>
                      <td
                        className={cn(
                          "p-2 text-xs",
                          ngay == null
                            ? "font-semibold text-rose-600 dark:text-rose-300"
                            : ngay > NGAY_LAU_CHUA_CHAM && "font-semibold text-amber-600 dark:text-amber-300",
                        )}
                      >
                        {ngay == null ? "Chưa từng chăm" : ngay === 0 ? "Hôm nay" : `${ngay} ngày trước`}
                        {k.so_cham > 0 && <span className="text-muted-foreground font-normal"> · {k.so_cham} lần</span>}
                      </td>
                      <td className={cn("p-2 text-xs", denHen && "font-semibold text-emerald-600 dark:text-emerald-300")}>
                        {k.resale_next_at ? formatDate(k.resale_next_at) : "—"}
                      </td>
                      {quanLy && !ts.nv && (
                        <td className="text-muted-foreground p-2 text-xs">
                          {k.resale_user_id ? (tenNv.get(k.resale_user_id) ?? "Nhân viên khác") : "Chưa ai"}
                        </td>
                      )}
                      <td className="p-2 text-right">
                        {k.phone && <CallButton leadId={k.id} phone={k.phone} size="sm" variant="outline" />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <nav className="flex flex-wrap items-center justify-between gap-2 text-sm" aria-label="Phân trang">
            <span className="text-muted-foreground text-xs">
              {((ts.trang - 1) * MOI_TRANG_CHIA + 1).toLocaleString("vi-VN")}–
              {Math.min(ts.trang * MOI_TRANG_CHIA, tongLoc).toLocaleString("vi-VN")} / {tongLoc.toLocaleString("vi-VN")} khách
            </span>
            <span className="flex items-center gap-1.5">
              {ts.trang > 1 && (
                <Link href={linkChia(ts, { trang: ts.trang - 1 })} className={chip(false)}>
                  ← Trước
                </Link>
              )}
              <span className="text-muted-foreground text-xs">
                Trang {ts.trang}/{soTrang}
              </span>
              {ts.trang < soTrang && (
                <Link href={linkChia(ts, { trang: ts.trang + 1 })} className={chip(false)}>
                  Tiếp →
                </Link>
              )}
            </span>
          </nav>
        </>
      )}
    </div>
  );
}
