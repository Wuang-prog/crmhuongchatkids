import Link from "next/link";
import { sql } from "drizzle-orm";
import { BadgeDollarSign, Gauge, LayoutDashboard, MessagesSquare, PackageCheck, Percent, Target } from "lucide-react";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { docKy } from "@/lib/ky-loc";
import { dkDonCuaNguoi, sanPhamCuaDon, soLieuMoiNguoi } from "@/lib/doanh-thu-team";
import { donTinhDoanhThuSql, tienHangDonSql } from "@/lib/tien-hang-don";
import { formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { KyLocForm } from "@/components/ky-loc-form";
import { BangSanPham, pct, TheSo, ThanhDat } from "@/components/sale-page-ui";
import { DonKhongTinh } from "@/components/don-khong-tinh";

export const metadata = { title: "Dashboard Sale · Hương Chất Kids - CRM" };

/**
 * DASHBOARD SALE PAGE (01/10/2026 — chủ: "Doanh thu, Mục tiêu, Đạt (%), Số tin nhắn nhận,
 * Số đơn thành công, Hiệu suất (%), lọc ngày/tháng/năm, danh sách sản phẩm lên đơn thành
 * công, số lượng, tổng tiền"). Sale page xem của CHÍNH MÌNH (dòng nhân sự nối tài khoản);
 * admin/QL chọn người để xem như họ thấy. Số cùng nguồn tab Sale & CSKH (lib/doanh-thu-team).
 */
export default async function SalePageDashboard({
  searchParams,
}: {
  searchParams: Promise<{ ky?: string; v?: string; ns?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale_page"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const ky = docKy(sp.ky, sp.v);
  const quanLy = user.role === "admin" || user.role === "ql";

  const { ds, nguoi } = await soLieuMoiNguoi(project.id, ky, user);
  const chon = quanLy
    ? (nguoi.find((n) => n.id === Number(sp.ns)) ??
      nguoi.filter((n) => n.nhom === "sale" && n.dangLam).sort((a, b) => b.doanhThu - a.doanhThu)[0] ??
      null)
    : (nguoi.find((n) => n.userId === user.id) ?? null);
  const dong = chon ? ds.find((d) => d.id === chon.id)! : null;

  // Tài khoản chưa nối bảng nhân sự: vẫn có đơn mình tự lên từ CRM; tin nhắn / mục tiêu chưa có.
  const dk = dkDonCuaNguoi(dong ? [dong] : [], "s", quanLy ? undefined : user.id);
  const [sanPham, le] = await Promise.all([
    sanPhamCuaDon(project.id, ky, user, dk),
    chon
      ? null
      : db.execute<{ n: number; t: string | null }>(sql`
          select count(*)::int as n, sum(${tienHangDonSql("s")})::bigint as t from shipping_orders s
          where ${donTinhDoanhThuSql("s", project.id, ky.from, ky.to, user)} and ${dk}`),
  ]);
  const doanhThu = chon?.doanhThu ?? Number(le?.rows[0]?.t ?? 0);
  const soDon = chon?.soDon ?? Number(le?.rows[0]?.n ?? 0);

  return (
    <div className="space-y-3">
      <PageHeader
        icon={LayoutDashboard}
        title="Dashboard"
        description={`${project.name} · ${chon ? chon.ten : user.displayName} · ${ky.nhan}`}
      />
      <KyLocForm kieu={ky.kieu} giaTri={ky.giaTri} />

      {quanLy && (
        <div className="flex flex-wrap gap-1.5">
          <span className="text-muted-foreground self-center text-xs">Xem như:</span>
          {nguoi
            .filter((n) => n.dangLam || n.soDon > 0)
            .map((n) => (
              <Link
                key={n.id}
                href={`/sale-page?ky=${ky.kieu}&v=${ky.giaTri}&ns=${n.id}`}
                className={`rounded-full border px-2.5 py-1 text-xs pointer-coarse:min-h-10 ${n.id === chon?.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground"}`}
              >
                {n.ten}
              </Link>
            ))}
        </div>
      )}
      {!chon && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          Tài khoản chưa được nối vào bảng nhân sự (Sale &amp; CSKH) — đang chỉ tính đơn bạn tự lên từ CRM. Nhờ
          quản lý nối tài khoản + thẻ Pancake + tên Nhanh để có đủ tin nhắn nhận, đơn lên trên Nhanh và mục tiêu.
        </p>
      )}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <TheSo nhan="Doanh thu" Icon={BadgeDollarSign} giaTri={formatMoney(doanhThu)} mau="text-emerald-600 dark:text-emerald-400" phu="tiền hàng đơn lên trong kỳ, trừ huỷ / hoàn / thất bại" />
        <TheSo
          nhan="Mục tiêu"
          Icon={Target}
          giaTri={chon?.mucTieu != null ? formatMoney(chon.mucTieu) : "Chưa đặt"}
          phu={ky.kieu === "ngay" ? "mục tiêu tháng ÷ số ngày" : ky.kieu === "nam" ? "cộng các tháng" : "mục tiêu tháng"}
        />
        <div className="hc-panel flex flex-col gap-1 p-3">
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <Gauge className="size-4" aria-hidden /> Đạt
          </span>
          <span className="font-heading text-2xl font-bold tabular-nums">{pct(chon?.dat)}</span>
          <ThanhDat dat={chon?.dat ?? null} />
        </div>
        <TheSo nhan="Tin nhắn nhận" Icon={MessagesSquare} giaTri={chon ? chon.tinNhan.toLocaleString("vi-VN") : "—"} phu="hội thoại có thẻ tên bạn" />
        <TheSo nhan="Số đơn" Icon={PackageCheck} giaTri={soDon.toLocaleString("vi-VN")} phu="đơn lên, không tính huỷ / hoàn / thất bại" />
        <TheSo nhan="Hiệu suất" Icon={Percent} giaTri={pct(chon?.hieuSuat)} phu="đơn / tin nhắn nhận" />
      </div>

      <DonKhongTinh projectId={project.id} from={ky.from} to={ky.to} user={user} dk={dk} />
      <BangSanPham ds={sanPham} tieuDe={`Sản phẩm đã lên đơn · ${ky.nhan}`} />
    </div>
  );
}
