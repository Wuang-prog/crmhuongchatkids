import Link from "next/link";
import { Download, NotebookPen } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getProjectTeam, getSelectedProject } from "@/lib/scope";
import { formatDateTime, vnDateString } from "@/lib/format";
import { StatusBadge, type LeadStatusValue } from "@/lib/status-meta";
import { xemToanBoDon } from "@/lib/pham-vi-don";
import { dichNoiDungNhatKy } from "@/lib/nhat-ky-doc";
import {
  docLoc,
  docNhatKy,
  LOAI_VIEC,
  tongTheoNhanVien,
  type LocNhatKy,
} from "@/lib/nhat-ky-lam-viec";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export const metadata = { title: "Nhật ký làm việc · HC CRM" };

const TEN_LOAI: Record<string, string> = {
  note: "Ghi chú",
  cham_soc: "Chăm sóc",
  goi: "Gọi",
  doi_trang_thai: "Trạng thái",
  len_don: "Lên đơn",
  tai_mua: "Tái mua",
};
const MAU_LOAI: Record<string, string> = {
  len_don: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  tai_mua: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  doi_trang_thai: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  cham_soc: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  goi: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  note: "bg-muted text-foreground",
};

function ngayCong(ngay: string, n: number): string {
  const d = new Date(`${ngay}T12:00:00+07:00`);
  return vnDateString(new Date(d.getTime() + n * 86_400_000));
}

function qs(loc: LocNhatKy, doi: Partial<Record<string, string | undefined>>): string {
  const p = new URLSearchParams();
  const goc: Record<string, string | undefined> = {
    tu: loc.tu,
    den: loc.den,
    nv: loc.nhanVien ? String(loc.nhanVien) : undefined,
    lk: loc.loaiKhach || undefined,
    lv: loc.loaiViec || undefined,
    q: loc.q || undefined,
    tatCa: loc.ganNhat ? undefined : "1",
    ...doi,
  };
  for (const [k, v] of Object.entries(goc)) if (v) p.set(k, v);
  return p.toString();
}

/**
 * NHẬT KÝ LÀM VIỆC (29/09/2026 — chủ: "phần ghi chú gần nhất cần lọc được để biết 1 ngày
 * nhân sự làm gì, kết quả như thế nào"). Admin/QL xem cả đội, nhân viên xem của mình.
 */
export default async function NhatKyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireUser();
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const loc = docLoc(sp);
  const xemHet = xemToanBoDon(user);
  const [ds, tong, doi] = await Promise.all([
    docNhatKy(project.id, user, loc),
    tongTheoNhanVien(project.id, user, loc),
    xemHet ? getProjectTeam(project.id) : Promise.resolve([]),
  ]);
  const homNay = vnDateString();
  const homQua = ngayCong(homNay, -1);
  const nhanKhoang = loc.tu === loc.den ? loc.tu.split("-").reverse().join("/") : `${loc.tu.split("-").reverse().join("/")} – ${loc.den.split("-").reverse().join("/")}`;
  const chip = (dang: boolean) =>
    cn(
      "rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors pointer-coarse:py-2",
      dang ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted",
    );

  return (
    <div className="space-y-3">
      <PageHeader
        icon={NotebookPen}
        title="Nhật ký làm việc"
        description={`${project.name} · ${nhanKhoang} · ${xemHet ? "cả đội" : user.displayName}`}
        actions={
          <Button asChild variant="outline" size="sm" className="h-9 pointer-coarse:min-h-11">
            <a href={`/api/export/nhat-ky?project=${project.id}&${qs(loc, {})}`}>
              <Download />
              Tải Excel
            </a>
          </Button>
        }
      />

      {/* BỘ LỌC */}
      <div className="hc-panel space-y-2.5 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-muted-foreground mr-1 text-xs font-semibold">Ngày ghi chú</span>
          <Link className={chip(loc.tu === homNay && loc.den === homNay)} href={`?${qs(loc, { tu: homNay, den: homNay })}`}>
            Hôm nay
          </Link>
          <Link className={chip(loc.tu === homQua && loc.den === homQua)} href={`?${qs(loc, { tu: homQua, den: homQua })}`}>
            Hôm qua
          </Link>
          <Link className={chip(loc.tu === ngayCong(homNay, -6) && loc.den === homNay)} href={`?${qs(loc, { tu: ngayCong(homNay, -6), den: homNay })}`}>
            7 ngày
          </Link>
          <Link className={chip(loc.tu === ngayCong(homNay, -29) && loc.den === homNay)} href={`?${qs(loc, { tu: ngayCong(homNay, -29), den: homNay })}`}>
            30 ngày
          </Link>
        </div>
        <form method="GET" className="flex flex-wrap items-end gap-2">
          <label className="text-muted-foreground text-xs">
            Từ
            <Input type="date" name="tu" defaultValue={loc.tu} className="h-9 w-40" />
          </label>
          <label className="text-muted-foreground text-xs">
            Đến
            <Input type="date" name="den" defaultValue={loc.den} className="h-9 w-40" />
          </label>
          {xemHet && (
            <label className="text-muted-foreground text-xs">
              Nhân viên
              <select
                name="nv"
                defaultValue={loc.nhanVien ?? ""}
                className="border-input bg-card block h-9 w-44 rounded-lg border px-2 text-sm"
              >
                <option value="">Tất cả</option>
                {doi.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.displayName}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="text-muted-foreground text-xs">
            Loại khách
            <select name="lk" defaultValue={loc.loaiKhach} className="border-input bg-card block h-9 w-36 rounded-lg border px-2 text-sm">
              <option value="">Tất cả</option>
              <option value="telesale">Telesale</option>
              <option value="cham_soc">Chăm sóc (Resale)</option>
            </select>
          </label>
          <label className="text-muted-foreground text-xs">
            Loại việc
            <select name="lv" defaultValue={loc.loaiViec} className="border-input bg-card block h-9 w-40 rounded-lg border px-2 text-sm">
              <option value="">Tất cả</option>
              {Object.entries(LOAI_VIEC).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.ten}
                </option>
              ))}
            </select>
          </label>
          <label className="text-muted-foreground min-w-40 flex-1 text-xs">
            Tìm
            <Input name="q" defaultValue={loc.q} placeholder="Tên, SĐT, nội dung…" className="h-9" />
          </label>
          <label className="text-muted-foreground flex h-9 items-center gap-1.5 text-xs">
            <input type="checkbox" name="tatCa" value="1" defaultChecked={!loc.ganNhat} />
            Xem tất cả ghi chú (không chỉ gần nhất)
          </label>
          <Button type="submit" size="sm" className="h-9">
            Lọc
          </Button>
        </form>
      </div>

      {/* TỔNG HỢP THEO NHÂN VIÊN — "kết quả như thế nào" */}
      <section className="hc-panel overflow-x-auto p-3">
        <h2 className="font-heading mb-2 text-base">Kết quả theo nhân viên</h2>
        {tong.length === 0 ? (
          <p className="text-muted-foreground text-sm">Không có hoạt động nào trong khoảng này.</p>
        ) : (
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="text-muted-foreground text-xs">
              <tr className="border-border border-b text-left">
                <th className="py-1.5 pr-2 font-medium">Nhân viên</th>
                <th className="py-1.5 pr-2 text-right font-medium">Khách đã chạm</th>
                <th className="py-1.5 pr-2 text-right font-medium">Ghi chú / chăm</th>
                <th className="py-1.5 pr-2 text-right font-medium">Chăm mốc hoàn thành</th>
                <th className="py-1.5 pr-2 text-right font-medium">Đổi trạng thái</th>
                <th className="py-1.5 pr-2 text-right font-medium">Lên đơn</th>
                <th className="py-1.5 text-right font-medium">Tái mua</th>
              </tr>
            </thead>
            <tbody>
              {tong.map((t) => (
                <tr key={t.userId} className="border-border/60 border-b last:border-b-0">
                  <td className="py-1.5 pr-2 font-medium">
                    {xemHet ? (
                      <Link href={`?${qs(loc, { nv: String(t.userId) })}`} className="hover:underline">
                        {t.ten}
                      </Link>
                    ) : (
                      t.ten
                    )}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{t.soKhach}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{t.ghiChu}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{t.chamXong}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{t.doiTrangThai}</td>
                  <td className={cn("py-1.5 pr-2 text-right tabular-nums", t.lenDon > 0 && "font-bold text-emerald-700")}>{t.lenDon}</td>
                  <td className={cn("py-1.5 text-right tabular-nums", t.taiMua > 0 && "font-bold text-emerald-700")}>{t.taiMua}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* DANH SÁCH */}
      <section className="hc-panel overflow-hidden">
        <p className="text-muted-foreground border-border/60 border-b px-3 py-2 text-xs">
          {ds.length.toLocaleString("vi-VN")} {loc.ganNhat ? "khách (ghi chú gần nhất mỗi khách)" : "ghi chú"}
          {ds.length >= 500 ? " — hiện 500 dòng mới nhất, thu hẹp bộ lọc hoặc tải Excel để xem đủ" : ""}
        </p>
        {ds.length === 0 ? (
          <p className="text-muted-foreground px-3 py-4 text-sm">Không có ghi chú nào.</p>
        ) : (
          <>
            {/* Máy tính: bảng như CRM cũ */}
            <table className="hidden w-full text-sm lg:table">
              <thead className="text-muted-foreground bg-muted/40 text-xs">
                <tr className="text-left">
                  <th className="px-3 py-2 font-medium">Khách</th>
                  <th className="px-2 py-2 font-medium">Thẻ</th>
                  <th className="px-2 py-2 font-medium">Nhân viên</th>
                  <th className="px-2 py-2 font-medium">Ngày giao</th>
                  <th className="px-2 py-2 font-medium">Loại</th>
                  <th className="px-2 py-2 font-medium">Trạng thái</th>
                  <th className="px-2 py-2 font-medium">Ghi chú</th>
                  <th className="px-3 py-2 font-medium">Lúc ghi</th>
                </tr>
              </thead>
              <tbody>
                {ds.map((d) => (
                  <tr key={d.id} className="border-border/60 hover:bg-muted/40 border-t align-top">
                    <td className="px-3 py-2">
                      <Link href={`/lead/${d.leadId}`} className="font-medium hover:underline">
                        {d.ten}
                      </Link>
                      <p className="text-muted-foreground font-mono text-[11px]">{d.sdt}</p>
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex max-w-40 flex-wrap gap-1">
                        {d.nhan.slice(0, 3).map((n) => (
                          <span key={n} className="bg-primary/10 text-primary rounded-full px-1.5 py-px text-[10px] font-semibold">
                            {n}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-2 py-2">{d.nhanVien}</td>
                    <td className="text-muted-foreground px-2 py-2 text-xs tabular-nums">{d.ngayGiao ? formatDateTime(d.ngayGiao) : "—"}</td>
                    <td className="px-2 py-2 text-xs">{d.laChamSoc ? "Resale" : "Telesale"}</td>
                    <td className="px-2 py-2">
                      <StatusBadge status={d.trangThai as LeadStatusValue} />
                    </td>
                    <td className="max-w-md px-2 py-2">
                      <span className={cn("mr-1.5 rounded px-1.5 py-px text-[10px] font-semibold", MAU_LOAI[d.loai])}>
                        {TEN_LOAI[d.loai] ?? d.loai}
                      </span>
                      <span className="whitespace-pre-wrap break-words">{dichNoiDungNhatKy(d.loai, d.noiDung)}</span>
                    </td>
                    <td className="text-muted-foreground px-3 py-2 text-xs whitespace-nowrap tabular-nums">{formatDateTime(d.luc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* Điện thoại: thẻ */}
            <ul className="lg:hidden">
              {ds.map((d) => (
                <li key={d.id} className="border-border/60 border-t p-3 first:border-t-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link href={`/lead/${d.leadId}`} className="font-medium hover:underline">
                      {d.ten}
                    </Link>
                    <StatusBadge status={d.trangThai as LeadStatusValue} />
                    <span className="text-muted-foreground text-[11px]">{d.laChamSoc ? "Resale" : "Telesale"}</span>
                  </div>
                  <p className="text-muted-foreground mt-0.5 text-[11px]">
                    {d.nhanVien} · {formatDateTime(d.luc)}
                    {d.ngayGiao ? ` · giao ${formatDateTime(d.ngayGiao)}` : ""}
                  </p>
                  <p className="mt-1 text-sm">
                    <span className={cn("mr-1.5 rounded px-1.5 py-px text-[10px] font-semibold", MAU_LOAI[d.loai])}>
                      {TEN_LOAI[d.loai] ?? d.loai}
                    </span>
                    <span className="whitespace-pre-wrap break-words">{dichNoiDungNhatKy(d.loai, d.noiDung)}</span>
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
