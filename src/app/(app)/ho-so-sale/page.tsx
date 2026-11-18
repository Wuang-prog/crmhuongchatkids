import Link from "next/link";
import { UserSquare2 } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { docKy } from "@/lib/ky-loc";
import { soLieuMoiNguoi } from "@/lib/doanh-thu-team";
import { dsNhanVienBan, laNhomCham, NHAN_VAI_TRO, tongHoatDong } from "@/lib/ho-so-sale";
import { vnDayStart, vnEndOfToday, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { KyLocForm } from "@/components/ky-loc-form";
import { pct } from "@/components/sale-page-ui";
import { cn } from "@/lib/utils";
import { docChucDanh } from "@/lib/chuc-danh";
import { ChucDanhBadge } from "@/components/chuc-danh-badge";

export const metadata = { title: "Hồ sơ Sale · Hương Chất Kids - CRM" };

/**
 * TAB SALE — HỒ SƠ NHÂN VIÊN (02/10/2026 — chủ: "Đối với tài khoản admin: tạo 1 tab Sale, mỗi
 * tài khoản sale có 1 profile riêng"). Danh sách mọi tài khoản đội bán của job: doanh thu +
 * đơn trong kỳ, việc làm hôm nay; bấm vào là hồ sơ riêng (/ho-so-sale/[id]). Admin / QL.
 */
export default async function HoSoSalePage({
  searchParams,
}: {
  searchParams: Promise<{ ky?: string; v?: string; nhom?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const ky = docKy(sp.ky, sp.v);
  const nhom = sp.nhom === "sale" || sp.nhom === "cham" ? sp.nhom : "";

  const [ds, so, homNay, trongKy, chucDanh] = await Promise.all([
    dsNhanVienBan(project.id),
    soLieuMoiNguoi(project.id, ky, user),
    tongHoatDong(project.id, vnDayStart(), vnEndOfToday()),
    tongHoatDong(project.id, ky.from, ky.to),
    // Chức danh NS / PS / LS tháng này (18/11/2026).
    docChucDanh().catch(() => new Map()),
  ]);
  const theoUser = new Map(so.nguoi.filter((n) => n.userId != null).map((n) => [n.userId!, n]));
  const dong = ds
    .filter((u) => (nhom === "cham" ? laNhomCham(u.role) : nhom === "sale" ? !laNhomCham(u.role) : true))
    .map((u) => ({ u, n: theoUser.get(u.id) ?? null, hn: homNay.get(u.id), kk: trongKy.get(u.id) }))
    .filter((x) => x.u.active || (x.n?.doanhThu ?? 0) > 0)
    .sort((a, b) => (b.n?.doanhThu ?? 0) - (a.n?.doanhThu ?? 0) || (b.kk?.soViec ?? 0) - (a.kk?.soViec ?? 0));
  const q = (o: Record<string, string>) => {
    const p = new URLSearchParams({ ky: ky.kieu, v: ky.giaTri, ...(nhom ? { nhom } : {}), ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return p.toString();
  };

  return (
    <div className="space-y-3">
      <PageHeader icon={UserSquare2} title="Hồ sơ Sale" description={`${project.name} · ${ky.nhan} · bấm vào tên để xem hồ sơ riêng`} />
      <KyLocForm kieu={ky.kieu} giaTri={ky.giaTri} />
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["", "Tất cả"],
            ["sale", "Telesale · Sale page"],
            ["cham", "CSKH · Resale"],
          ] as const
        ).map(([k, nhan]) => (
          <Link
            key={k}
            href={`/ho-so-sale?${q({ nhom: k })}`}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-medium pointer-coarse:min-h-11",
              nhom === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground",
            )}
          >
            {nhan}
          </Link>
        ))}
      </div>

      <section className="hc-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground border-b text-left text-xs">
              <tr>
                <th className="px-3 py-2 font-medium">Nhân viên</th>
                <th className="px-3 py-2 text-right font-medium">Doanh thu</th>
                <th className="px-3 py-2 text-right font-medium">Đơn</th>
                <th className="px-3 py-2 text-right font-medium">Đạt MT</th>
                <th className="px-3 py-2 text-right font-medium">Khách đã làm (kỳ)</th>
                <th className="px-3 py-2 text-right font-medium">Hôm nay: khách · việc</th>
                <th className="px-3 py-2 text-right font-medium">Gọi / ghi chú hôm nay</th>
              </tr>
            </thead>
            <tbody>
              {dong.map(({ u, n, hn, kk }) => (
                <tr key={u.id} className="hover:bg-muted/40 border-b last:border-0">
                  <td className="px-3 py-2">
                    <Link href={`/ho-so-sale/${u.id}?ky=${ky.kieu}&v=${ky.giaTri}`} className="font-medium hover:underline">
                      {u.ten}
                    </Link>
                    {chucDanh.get(u.id) && <ChucDanhBadge ma={chucDanh.get(u.id)!.ma} doanhThu={chucDanh.get(u.id)!.doanhThu} className="ml-1.5 align-middle" />}
                    <span className="text-muted-foreground ml-1.5 text-xs">
                      {NHAN_VAI_TRO[u.role] ?? u.role}
                      {u.active ? "" : " · đã khoá"}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(n?.doanhThu ?? 0)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{n?.soDon ?? 0}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{pct(n?.dat)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{(kk?.soKhach ?? 0).toLocaleString("vi-VN")}</td>
                  <td className={cn("px-3 py-2 text-right tabular-nums", !hn && u.active && "text-rose-600")}>
                    {hn ? `${hn.soKhach} · ${hn.soViec}` : "0"}
                  </td>
                  <td className="text-muted-foreground px-3 py-2 text-right tabular-nums">
                    {hn ? `${hn.goi} / ${hn.ghiChu}` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {dong.length === 0 && <p className="text-muted-foreground px-3 py-4 text-sm">Chưa có tài khoản đội bán trong job này.</p>}
      </section>
      <p className="text-muted-foreground text-xs">
        Doanh thu / đơn: cùng cách tính tab Sale &amp; CSKH (tiền hàng đơn Nhanh thành công). Việc = gọi, ghi chú, chăm sóc, đổi trạng thái, lên đơn, tái mua ghi trên CRM. Số đỏ = hôm nay chưa ghi việc nào.
      </p>
    </div>
  );
}
