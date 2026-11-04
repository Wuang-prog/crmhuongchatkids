import Link from "next/link";
import { and, count, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import {
  BadgeDollarSign,
  CalendarDays,
  HeartHandshake,
  MessagesSquare,
  Package,
  Percent,
  Wallet,
} from "lucide-react";
import { db } from "@/db";
import { dieuKienDonCuaToi } from "@/lib/pham-vi-don";
import { leads, resaleOrders, shippingOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { cuoiThangVn, dauThangVn } from "@/lib/thang-vn";
import { danhSachThang, laThangHopLe, nhanThang } from "@/lib/muc-tieu";
import { formatDate, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { StatTile } from "@/components/stat-tile";
import { EmptyState } from "@/components/empty-state";
import { NoProject } from "@/components/no-project";
import { ShippingBadge } from "@/lib/shipping-meta";
import { ThangCuaToi } from "./thang-cua-toi";
import { soLieuCaNhanPage } from "@/lib/so-lieu-ban-hang";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vnDateString } from "@/lib/format";
import { laDoiPage } from "@/lib/vai-tro";

export const metadata = { title: "Doanh số của tôi · Hương Chất Kids - CRM" };

/**
 * DOANH SỐ BẢN THÂN cho CSKH/sale (21/09/2026 — chủ: tài khoản CSKH cần "hiển thị …
 * doanh số bản thân").
 *
 * Trước đây người chăm sóc không có chỗ nào xem mình bán được bao nhiêu: báo cáo nhân
 * sự chỉ admin/QL vào được. Màn này CHỈ nói về chính người đang đăng nhập — cùng công
 * thức với báo cáo của QL (đơn đầu theo `closed_at` + đơn tái mua theo `resale_orders`)
 * để hai bên không bao giờ lệch số rồi cãi nhau.
 */
export default async function DoanhSoCuaToiPage({
  searchParams,
}: {
  searchParams: Promise<{ thang?: string }>;
}) {
  const user = await requireUser();
  // QL/admin đã có báo cáo đầy đủ ở /reports/nhan-su; màn này cho người trực tiếp bán.
  requireRolePage(user, ["sale", "resale", "cskh", "sale_page", "ql", "admin"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;

  const sp = await searchParams;
  const ds = danhSachThang(6);
  const thang = laThangHopLe(sp.thang) && ds.includes(sp.thang) ? sp.thang : ds[0];
  const from = dauThangVn(thang)!;
  const to = cuoiThangVn(thang)!;

  // Đơn GHI NHẬN CHO MÌNH (28/09/2026): bấm từ CRM, hoặc đơn Nhanh mang tên NV Nhanh của
  // mình — cùng luật với mọi màn khác (lib/pham-vi-don.ts). Vai "resale" = luật CÁ NHÂN
  // thuần: admin không bung ra toàn bộ, Telesale không cộng đơn tài khoản chung "Telesale"
  // của cả nhóm vào doanh số riêng (28/09/2026).
  const donCuaToi = await dieuKienDonCuaToi({ id: user.id, role: "resale" }, "shipping_orders");
  const [dauR, tmR, dangCamR, nhanChamR, giaoR, donGanDay] =
    await Promise.all([
      // Đơn đầu: lead mình gọi, chốt trong tháng.
      db
        .select({
          n: count(),
          rev: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
        })
        .from(leads)
        .where(
          and(
            eq(leads.projectId, project.id),
            eq(leads.assignedTo, user.id),
            isNotNull(leads.closedAt),
            gte(leads.closedAt, from),
            lte(leads.closedAt, to),
          ),
        ),
      // Đơn tái mua mình up được trong tháng.
      db
        .select({
          n: count(),
          rev: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
        })
        .from(resaleOrders)
        .where(
          and(
            eq(resaleOrders.projectId, project.id),
            eq(resaleOrders.resaleUserId, user.id),
            gte(resaleOrders.closedAt, from),
            lte(resaleOrders.closedAt, to),
          ),
        ),
      // Khách đang giữ NGAY BÂY GIỜ (không theo kỳ).
      db
        .select({ n: count() })
        .from(leads)
        .where(
          and(eq(leads.projectId, project.id), eq(leads.resaleUserId, user.id)),
        ),
      // Khách được giao chăm trong tháng — mẫu số của hiệu suất.
      db
        .select({ n: count() })
        .from(leads)
        .where(
          and(
            eq(leads.projectId, project.id),
            eq(leads.resaleUserId, user.id),
            isNotNull(leads.resaleAssignedAt),
            gte(leads.resaleAssignedAt, from),
            lte(leads.resaleAssignedAt, to),
          ),
        ),
      // Đơn mình lên đã GIAO THÀNH CÔNG trong tháng (tiền thật về).
      db
        .select({
          n: count(),
          rev: sql<number>`coalesce(sum(${shippingOrders.codAmount}), 0)::bigint`,
        })
        .from(shippingOrders)
        .where(
          and(
            eq(shippingOrders.projectId, project.id),
            donCuaToi,
            eq(shippingOrders.isMock, false),
            eq(shippingOrders.status, "da_giao"),
            gte(shippingOrders.createdAt, from),
            lte(shippingOrders.createdAt, to),
          ),
        ),
      // 15 đơn gần nhất mình lên — soát lại việc mình làm.
      db
        .select({
          id: shippingOrders.id,
          leadId: shippingOrders.leadId,
          nhanhOrderId: shippingOrders.nhanhOrderId,
          ten: shippingOrders.customerName,
          cod: shippingOrders.codAmount,
          status: shippingOrders.status,
          createdAt: shippingOrders.createdAt,
        })
        .from(shippingOrders)
        .where(
          and(
            eq(shippingOrders.projectId, project.id),
            donCuaToi,
            eq(shippingOrders.isMock, false),
            gte(shippingOrders.createdAt, from),
            lte(shippingOrders.createdAt, to),
          ),
        )
        .orderBy(desc(shippingOrders.createdAt))
        .limit(15),
    ]);

  const dau = { n: Number(dauR[0]?.n ?? 0), rev: Number(dauR[0]?.rev ?? 0) };
  const tm = { n: Number(tmR[0]?.n ?? 0), rev: Number(tmR[0]?.rev ?? 0) };
  const tongDon = dau.n + tm.n;
  const tongTien = dau.rev + tm.rev;
  const dangCam = Number(dangCamR[0]?.n ?? 0);
  const nhanCham = Number(nhanChamR[0]?.n ?? 0);
  const giao = { n: Number(giaoR[0]?.n ?? 0), rev: Number(giaoR[0]?.rev ?? 0) };
  const hieuSuat = nhanCham > 0 ? Math.round((tongDon / nhanCham) * 1000) / 10 : null;
  // CSKH page (25/09/2026): không có "đơn đầu / tái mua / khách giao chăm" — số của họ là
  // đơn Nhanh + mess nhận, tính y như tab Sale & CSKH (lib/so-lieu-ban-hang.ts).
  const soPage =
    laDoiPage(user.role) ? await soLieuCaNhanPage(project.id, user.id, from, to, user) : null;

  return (
    <div className="lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        className="mb-3"
        icon={BadgeDollarSign}
        title="Doanh số của tôi"
        description={`${user.displayName} · ${project.name} · tháng ${nhanThang(thang)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm" className="h-9 pointer-coarse:min-h-11">
              <a
                href={`/api/export/don-hang?project=${project.id}&cuaToi=1&period=custom&from=${vnDateString(from)}&to=${vnDateString(to)}`}
              >
                <Download />
                Tải Excel đơn của tôi
              </a>
            </Button>
            <ThangCuaToi thang={thang} danhSach={ds} />
          </div>
        }
      />

      {soPage ? (
        // CSKH PAGE: cùng cách tính với tab Sale & CSKH + Dashboard (đơn Nhanh).
        <div className="hc-stagger mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile
            icon={Wallet}
            tone="green"
            accent
            label="Doanh số tháng"
            count={soPage.doanhThu}
            countFormat={soPage.doanhThu >= 100_000_000 ? "moneyCompact" : "money"}
            sub={`${soPage.soDon} đơn Nhanh · trừ huỷ/hoàn`}
          />
          <StatTile
            icon={Package}
            label="Số đơn"
            count={soPage.soDon}
            sub={giao.n > 0 ? `${giao.n} đơn đã giao thành công` : "chưa có đơn giao xong"}
          />
          <StatTile
            icon={MessagesSquare}
            label="Mess nhận"
            value={soPage.messNhan === null ? "—" : soPage.messNhan.toLocaleString("vi-VN")}
            sub={
              soPage.messNhan === null
                ? "QL chưa nối thẻ Pancake của bạn (trang Sale & CSKH)"
                : "hội thoại mang thẻ tên bạn, khách có nhắn trong tháng"
            }
          />
          <StatTile
            icon={Percent}
            label="% đơn / mess"
            value={
              soPage.messNhan
                ? `${(Math.round((soPage.soDon / soPage.messNhan) * 1000) / 10).toLocaleString("vi-VN")}%`
                : "—"
            }
            sub={soPage.messNhan ? `${soPage.soDon} đơn / ${soPage.messNhan} mess` : "cần số mess nhận"}
          />
        </div>
      ) : (
      <div className="hc-stagger mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon={Wallet}
          tone="green"
          accent
          label="Doanh số tháng"
          count={tongTien}
          countFormat={tongTien >= 100_000_000 ? "moneyCompact" : "money"}
          sub={`${dau.n} đơn đầu · ${tm.n} tái mua`}
        />
        <StatTile
          icon={Package}
          label="Số đơn chốt"
          count={tongDon}
          sub={giao.n > 0 ? `${giao.n} đơn đã giao thành công` : "chưa có đơn giao xong"}
        />
        <StatTile
          icon={HeartHandshake}
          label="Khách đang chăm"
          count={dangCam}
          sub={`nhận thêm ${nhanCham} khách trong tháng`}
        />
        <StatTile
          icon={Percent}
          tone={hieuSuat !== null && hieuSuat >= 20 ? "green" : "amber"}
          label="Hiệu suất"
          value={hieuSuat === null ? "—" : `${hieuSuat.toLocaleString("vi-VN")}%`}
          sub={
            hieuSuat === null
              ? "chưa nhận khách nào trong tháng"
              : `${tongDon} đơn / ${nhanCham} khách nhận`
          }
        />
      </div>
      )}

      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 flex items-center gap-1.5 text-sm">
          <CalendarDays className="size-4" aria-hidden />
          Đơn tôi đã lên trong tháng ({donGanDay.length})
        </h2>
        {donGanDay.length === 0 ? (
          <EmptyState
            icon={Package}
            title="Chưa lên đơn nào tháng này"
            description="Đơn bạn lên từ trang khách hoặc hộp thư sẽ hiện ở đây."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground text-xs">
                <tr className="text-left">
                  <th className="py-1.5 pr-2 font-medium">Ngày</th>
                  <th className="py-1.5 pr-2 font-medium">Khách</th>
                  <th className="py-1.5 pr-2 font-medium">Mã đơn</th>
                  <th className="py-1.5 pr-2 text-right font-medium">COD</th>
                  <th className="py-1.5 font-medium">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-border/60 divide-y">
                {donGanDay.map((d) => (
                  <tr key={d.id}>
                    <td className="py-1.5 pr-2 whitespace-nowrap tabular-nums">
                      {formatDate(d.createdAt)}
                    </td>
                    <td className="py-1.5 pr-2">
                      <Link href={`/lead/${d.leadId}`} className="hover:underline">
                        {d.ten}
                      </Link>
                    </td>
                    <td className="text-muted-foreground py-1.5 pr-2 font-mono text-xs">
                      {d.nhanhOrderId ?? "—"}
                    </td>
                    <td className="py-1.5 pr-2 text-right font-medium tabular-nums">
                      {formatMoney(d.cod)}
                    </td>
                    <td className="py-1.5">
                      <ShippingBadge status={d.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-muted-foreground mt-2 text-[11px]">
          Doanh số = đơn đầu chốt trong tháng + đơn tái mua ghi trong tháng — cùng công
          thức với báo cáo của quản lý, nên hai bên không lệch số.
        </p>
      </section>
    </div>
  );
}
