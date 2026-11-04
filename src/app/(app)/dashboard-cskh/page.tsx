import Link from "next/link";
import { sql } from "drizzle-orm";
import {
  BadgeDollarSign,
  Crown,
  HeartHandshake,
  Inbox,
  LayoutDashboard,
  ListChecks,
  PackageCheck,
  UserRoundX,
} from "lucide-react";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { getProjectResaleStaff, getSelectedProject, requireRolePage } from "@/lib/scope";
import { docKy } from "@/lib/ky-loc";
import { dkDonCuaNguoi, sanPhamCuaDon, soLieuMoiNguoi } from "@/lib/doanh-thu-team";
import { DonKhongTinh } from "@/components/don-khong-tinh";
import { donTinhDoanhThuSql, tienHangDonSql } from "@/lib/tien-hang-don";
import { soLieuCskh } from "@/lib/so-lieu-cskh";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { KyLocForm } from "@/components/ky-loc-form";
import { BangSanPham, pct, TheSo } from "@/components/sale-page-ui";

export const metadata = { title: "Dashboard CSKH · Hương Chất Kids - CRM" };

/**
 * DASHBOARD CSKH (02/10/2026 — chủ: "Đối với tài khoản CSKH: Dashboard doanh thu theo ngày,
 * tháng, năm; nhận bao nhiêu data; chăm sóc được bao nhiêu data; bao nhiêu data chưa chăm; số
 * đơn; sản phẩm đang bán tốt nhất"). CSKH (resale / CSKH page) xem của CHÍNH MÌNH; admin/QL
 * chọn người để xem như họ thấy. Data chăm: lib/so-lieu-cskh.ts. Đơn: lib/doanh-thu-team.ts.
 */
export default async function DashboardCskh({
  searchParams,
}: {
  searchParams: Promise<{ ky?: string; v?: string; u?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "resale", "cskh"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const ky = docKy(sp.ky, sp.v);
  const quanLy = user.role === "admin" || user.role === "ql";

  const doi = quanLy ? (await getProjectResaleStaff(project.id)).filter((u) => u.role === "resale" || u.role === "cskh") : [];
  const uid = quanLy ? (doi.find((u) => u.id === Number(sp.u))?.id ?? doi[0]?.id ?? null) : user.id;
  const tenXem = quanLy ? (doi.find((u) => u.id === uid)?.displayName ?? "—") : user.displayName;

  if (uid == null) {
    return (
      <div className="space-y-3">
        <PageHeader icon={LayoutDashboard} title="Dashboard CSKH" description={project.name} />
        <p className="text-muted-foreground text-sm">Job này chưa có tài khoản CSKH (resale) nào.</p>
      </div>
    );
  }

  const { ds, nguoi } = await soLieuMoiNguoi(project.id, ky, user);
  const chon = nguoi.find((n) => n.userId === uid) ?? null;
  const dong = chon ? ds.find((d) => d.id === chon.id)! : null;
  const dk = dkDonCuaNguoi(dong ? [dong] : [], "s", uid);
  const [data, sanPham, le] = await Promise.all([
    soLieuCskh(project.id, uid, ky, user),
    sanPhamCuaDon(project.id, ky, user, dk),
    chon
      ? null
      : db.execute<{ n: number; t: string | null }>(sql`
          select count(*)::int as n, sum(${tienHangDonSql("s")})::bigint as t from shipping_orders s
          where ${donTinhDoanhThuSql("s", project.id, ky.from, ky.to, user)} and ${dk}`),
  ]);
  const doanhThu = chon?.doanhThu ?? Number(le?.rows[0]?.t ?? 0);
  const soDon = chon?.soDon ?? Number(le?.rows[0]?.n ?? 0);
  const spTot = sanPham[0] ?? null;
  const q = (o: Record<string, string>) => new URLSearchParams({ ky: ky.kieu, v: ky.giaTri, ...(quanLy && uid ? { u: String(uid) } : {}), ...o }).toString();

  return (
    <div className="space-y-3">
      <PageHeader icon={LayoutDashboard} title="Dashboard CSKH" description={`${project.name} · ${tenXem} · ${ky.nhan}`} />
      <KyLocForm kieu={ky.kieu} giaTri={ky.giaTri} />

      {quanLy && doi.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <span className="text-muted-foreground self-center text-xs">Xem như:</span>
          {doi.map((u) => (
            <Link
              key={u.id}
              href={`/dashboard-cskh?${q({ u: String(u.id) })}`}
              className={`rounded-full border px-2.5 py-1 text-xs pointer-coarse:min-h-10 ${u.id === uid ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground"}`}
            >
              {u.displayName}
            </Link>
          ))}
        </div>
      )}

      {/* VIỆC HÔM NAY — đặt trên cùng: mở máy ra là biết hôm nay phải chăm ai. */}
      <Link
        href="/viec-hom-nay"
        className="hc-panel border-primary/30 bg-primary/5 hover:bg-primary/10 flex flex-wrap items-center gap-3 p-3"
      >
        <ListChecks className="text-primary size-6" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-heading text-sm font-semibold">Việc cần làm hôm nay</p>
          <p className="text-muted-foreground text-xs">
            {data.viecHomNay} khách đến hạn chăm hôm nay
            {data.viecQuaHan > 0 ? ` · ${data.viecQuaHan} việc quá hạn chưa xong` : ""}
          </p>
        </div>
        <span className="text-primary text-sm font-semibold">Mở danh sách →</span>
      </Link>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <TheSo nhan="Doanh thu" Icon={BadgeDollarSign} giaTri={formatMoney(doanhThu)} mau="text-emerald-600 dark:text-emerald-400" phu="tiền hàng đơn lên trong kỳ, trừ huỷ / hoàn / thất bại" />
        <TheSo nhan="Số đơn" Icon={PackageCheck} giaTri={soDon.toLocaleString("vi-VN")} phu="không tính huỷ / hoàn / thất bại" />
        <TheSo
          nhan="Sản phẩm bán tốt nhất"
          Icon={Crown}
          giaTri={spTot ? spTot.ten : "—"}
          phu={spTot ? `${spTot.soLuong.toLocaleString("vi-VN")} sp · ${formatMoney(spTot.tien)}` : "chưa có đơn trong kỳ"}
        />
        <TheSo nhan="Đang giữ chăm" Icon={HeartHandshake} giaTri={data.dangGiu.toLocaleString("vi-VN")} phu="khách đang giao cho bạn" />
        <TheSo nhan="Nhận data" Icon={Inbox} giaTri={data.nhanTrongKy.toLocaleString("vi-VN")} phu={`khách được giao trong ${ky.nhan}`} />
        <TheSo
          nhan="Đã chăm sóc"
          Icon={HeartHandshake}
          giaTri={data.daChamTrongKy.toLocaleString("vi-VN")}
          mau="text-sky-600 dark:text-sky-400"
          phu="khách có gọi / ghi chú / chăm / lên đơn / nhắn page trong kỳ"
        />
        <TheSo
          nhan="Chưa chăm"
          Icon={UserRoundX}
          giaTri={data.chuaCham.toLocaleString("vi-VN")}
          mau={data.chuaCham > 0 ? "text-rose-600 dark:text-rose-400" : undefined}
          phu={`đang giữ mà chưa chăm lần nào · ${pct(data.dangGiu ? Math.round((data.chuaCham / data.dangGiu) * 1000) / 10 : null)}`}
        />
      </div>
      <DonKhongTinh projectId={project.id} from={ky.from} to={ky.to} user={user} dk={dk} />

      <div className="grid gap-3 lg:grid-cols-2">
        <BangSanPham ds={sanPham} tieuDe={`Sản phẩm bán được · ${ky.nhan}`} />
        <section className="hc-panel overflow-hidden">
          <h2 className="font-heading border-b px-3 py-2 text-sm">
            Khách chưa chăm lần nào <span className="text-muted-foreground font-normal">· giao lâu nhất lên trước</span>
          </h2>
          {data.dsChuaCham.length === 0 ? (
            <p className="text-muted-foreground px-3 py-4 text-sm">Đã chăm hết khách đang giữ. 👍</p>
          ) : (
            <ul className="divide-y text-sm">
              {data.dsChuaCham.map((k) => (
                <li key={k.id}>
                  <Link href={`/khach-hang/${k.id}`} className="hover:bg-muted flex items-center gap-2 px-3 py-2 pointer-coarse:min-h-11">
                    <span className="min-w-0 flex-1 truncate font-medium">{k.ten}</span>
                    <span className="text-muted-foreground tabular-nums">{k.sdt}</span>
                    <span className="text-muted-foreground hidden text-xs sm:inline">{k.giaoLuc ? `giao ${formatDateTime(k.giaoLuc)}` : ""}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {data.chuaCham > data.dsChuaCham.length && (
            <p className="text-muted-foreground border-t px-3 py-1.5 text-xs">Hiện {data.dsChuaCham.length}/{data.chuaCham} khách.</p>
          )}
        </section>
      </div>
    </div>
  );
}
