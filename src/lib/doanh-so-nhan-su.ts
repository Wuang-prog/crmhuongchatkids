import "server-only";
import { and, count, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, resaleOrders } from "@/db/schema";
import { getProjectTeam } from "@/lib/scope";
import { hideWholesaleByLeadCond, hideWholesaleCond } from "@/lib/wholesale";
import type { User } from "@/db/schema";

// DOANH SỐ TỪNG NHÂN SỰ — dùng chung cho trang report + route xuất CSV, để hai bên
// không lệch số. Gộp đơn đầu (assigned_to + closed_at) và tái mua (resale_user_id +
// resale_orders.closed_at) về một dòng mỗi người; liệt kê ĐỦ mọi nhân sự của job.

export type DongDoanhSo = {
  id: number;
  name: string;
  role: User["role"];
  /** Lead đang giữ NGAY BÂY GIỜ (không theo kỳ). */
  dangCam: number;
  /** Lead được chia trong kỳ (theo ngày chia). */
  nhan: number;
  /**
   * Khách được GIAO CHĂM trong kỳ (resale_assigned_at) — 18/09/2026. Đội thực tế bán qua
   * chăm sóc khách cũ (tháng 9: 812 khách giao, chỉ 2 lead chia), nên "mess nhận" của
   * một CSKH chính là số này. Cộng với `nhan` ra tổng số khách người đó được đưa.
   */
  nhanCham: number;
  chot: number;
  revenue: number;
  /** Giá trị đơn trung bình = doanh thu ÷ đơn chốt. */
  aov: number;
};

export async function doanhSoNhanSu(
  projectId: number,
  from: Date,
  to: Date,
  /**
   * Người đang xem — để loại KHÁCH SỈ khỏi số của QL, khớp với các báo cáo khác.
   * Bỏ trống = không lọc (giữ hành vi cũ cho chỗ gọi chưa truyền).
   */
  user?: Parameters<typeof hideWholesaleCond>[0],
): Promise<DongDoanhSo[]> {
  const locSi = user ? hideWholesaleCond(user) : undefined;
  const [team, dangCam, camResale, nhan, nhanCham, closedDau, taiMua] = await Promise.all([
    getProjectTeam(projectId),
    db
      .select({ uid: leads.assignedTo, n: count() })
      .from(leads)
      .where(and(eq(leads.projectId, projectId), isNotNull(leads.assignedTo), locSi))
      .groupBy(leads.assignedTo),
    // KHÁCH ĐANG CHĂM (resale_user_id) — 03/09/2026. Trước đây "Đang cầm" chỉ đếm
    // assigned_to (người GỌI), nên người làm CHĂM SÓC SAU BÁN giữ hàng trăm khách vẫn
    // hiện 0, nhìn như không làm gì.
    db
      .select({ uid: leads.resaleUserId, n: count() })
      .from(leads)
      .where(and(eq(leads.projectId, projectId), isNotNull(leads.resaleUserId), locSi))
      .groupBy(leads.resaleUserId),
    db
      .select({ uid: leads.assignedTo, n: count() })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, projectId),
          isNotNull(leads.assignedTo),
          isNotNull(leads.assignedAt),
          gte(leads.assignedAt, from),
          lte(leads.assignedAt, to),
        ),
      )
      .groupBy(leads.assignedTo),
    db
      .select({ uid: leads.resaleUserId, n: count() })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, projectId),
          isNotNull(leads.resaleUserId),
          isNotNull(leads.resaleAssignedAt),
          gte(leads.resaleAssignedAt, from),
          lte(leads.resaleAssignedAt, to),
          locSi,
        ),
      )
      .groupBy(leads.resaleUserId),
    db
      .select({
        uid: leads.assignedTo,
        n: count(),
        rev: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, projectId),
          isNotNull(leads.assignedTo),
          isNotNull(leads.closedAt),
          gte(leads.closedAt, from),
          lte(leads.closedAt, to),
        ),
      )
      .groupBy(leads.assignedTo),
    db
      .select({
        uid: resaleOrders.resaleUserId,
        n: count(),
        rev: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .where(
        and(
          eq(resaleOrders.projectId, projectId),
          ...(user ? [hideWholesaleByLeadCond(user, resaleOrders.leadId)] : []),
          gte(resaleOrders.closedAt, from),
          lte(resaleOrders.closedAt, to),
        ),
      )
      .groupBy(resaleOrders.resaleUserId),
  ]);

  const camBy = new Map(dangCam.map((r) => [r.uid, Number(r.n)]));
  const camResaleBy = new Map(camResale.map((r) => [r.uid, Number(r.n)]));
  const nhanBy = new Map(nhan.map((r) => [r.uid, Number(r.n)]));
  const nhanChamBy = new Map(nhanCham.map((r) => [r.uid, Number(r.n)]));
  const dauBy = new Map(
    closedDau.map((r) => [r.uid, { n: Number(r.n), rev: Number(r.rev) }]),
  );
  const tmBy = new Map(
    taiMua.map((r) => [r.uid, { n: Number(r.n), rev: Number(r.rev) }]),
  );

  return team
    .map((u) => {
      const dau = dauBy.get(u.id) ?? { n: 0, rev: 0 };
      const tm = tmBy.get(u.id) ?? { n: 0, rev: 0 };
      const chot = dau.n + tm.n;
      const revenue = dau.rev + tm.rev;
      return {
        id: u.id,
        name: u.displayName,
        role: u.role,
        // Người kiêm nhiệm (vừa gọi vừa chăm) cộng cả hai — đó là tổng khách họ giữ.
        dangCam: (camBy.get(u.id) ?? 0) + (camResaleBy.get(u.id) ?? 0),
        nhan: nhanBy.get(u.id) ?? 0,
        nhanCham: nhanChamBy.get(u.id) ?? 0,
        chot,
        revenue,
        aov: chot > 0 ? Math.round(revenue / chot) : 0,
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.chot - a.chot);
}
