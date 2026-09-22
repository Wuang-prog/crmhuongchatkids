import "server-only";
import { and, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, mucTieuThang, resaleOrders, type User } from "@/db/schema";
import { hideWholesaleCond } from "@/lib/wholesale";
import { doanhSoNhanSu, type DongDoanhSo } from "@/lib/doanh-so-nhan-su";
import { cuoiThangVn, dauThangVn } from "@/lib/thang-vn";
import { tinhTienDoThang, type TienDoThang } from "@/lib/muc-tieu";

// ════════════════════════════════════════════════════════════════════════════
// MỤC TIÊU THÁNG + BẢNG SALE trên dashboard (18/09/2026, chủ yêu cầu 7 mục).
//
// DOANH THU THÁNG = lead chốt trong tháng (closed_at, coalesce(real_value, value)) +
// đơn tái mua ghi trong tháng (resale_orders.closed_at) — ĐÚNG công thức tile "Doanh thu
// tháng" của dashboard và /reports/monthly, để một con số ở mọi chỗ.
//
// MESS NHẬN của một người = lead được CHIA (assigned_at) + khách được GIAO CHĂM
// (resale_assigned_at) trong tháng. Đo 18/09: tháng 9 có 812 khách giao chăm, 2 lead
// chia; `conversations.assigned_to` không ai dùng (0/300k) nên không lấy số hộp thư.
// ĐƠN + DOANH SỐ từng người = `doanhSoNhanSu` (cùng hàm với /reports/nhan-su).
// ════════════════════════════════════════════════════════════════════════════

export type DongSale = {
  id: number;
  name: string;
  role: DongDoanhSo["role"];
  messNhan: number;
  soDon: number;
  /** % đơn / mess nhận; null khi chưa nhận ai. */
  hieuSuat: number | null;
  doanhSo: number;
};

export type TongKetThang = {
  tienDo: TienDoThang;
  /** Tách nguồn để giải thích con số tổng. */
  donDau: { n: number; rev: number };
  taiMua: { n: number; rev: number };
  sale: DongSale[];
  saleDoanhSoCaoNhat: DongSale | null;
  saleHieuQuaNhat: DongSale | null;
  mucTieuDatBoi: { ten: string | null; luc: Date } | null;
};

/** Ngưỡng mess nhận tối thiểu để xét "hiệu quả nhất" — 1/1 = 100% là số ảo. */
export const HIEU_QUA_MESS_TOI_THIEU = 10;

export async function docMucTieu(
  projectId: number,
  thang: string,
): Promise<{ doanhThu: number; updatedBy: number | null; updatedAt: Date } | null> {
  const r = await db.query.mucTieuThang.findFirst({
    where: and(eq(mucTieuThang.projectId, projectId), eq(mucTieuThang.thang, thang)),
  });
  return r ? { doanhThu: r.doanhThu, updatedBy: r.updatedBy, updatedAt: r.updatedAt } : null;
}

export async function datMucTieu(v: {
  projectId: number;
  thang: string;
  doanhThu: number;
  userId: number;
}): Promise<void> {
  await db
    .insert(mucTieuThang)
    .values({
      projectId: v.projectId,
      thang: v.thang,
      doanhThu: v.doanhThu,
      updatedBy: v.userId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [mucTieuThang.projectId, mucTieuThang.thang],
      set: { doanhThu: v.doanhThu, updatedBy: v.userId, updatedAt: new Date() },
    });
}

export async function tongKetThang(
  projectId: number,
  thang: string,
  user: User,
  now = Date.now(),
): Promise<TongKetThang | null> {
  const from = dauThangVn(thang);
  const to = cuoiThangVn(thang);
  if (!from || !to) return null;
  const anSi = hideWholesaleCond(user);

  const [dauR, tmR, mucTieu, nhanSu] = await Promise.all([
    db
      .select({
        n: sql<number>`count(*)::int`,
        rev: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, projectId),
          anSi,
          isNotNull(leads.closedAt),
          gte(leads.closedAt, from),
          lte(leads.closedAt, to),
        ),
      ),
    db
      .select({
        n: sql<number>`count(*)::int`,
        rev: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .innerJoin(leads, eq(leads.id, resaleOrders.leadId))
      .where(
        and(
          eq(resaleOrders.projectId, projectId),
          anSi,
          gte(resaleOrders.closedAt, from),
          lte(resaleOrders.closedAt, to),
        ),
      ),
    docMucTieu(projectId, thang),
    doanhSoNhanSu(projectId, from, to, user),
  ]);

  const donDau = { n: Number(dauR[0]?.n ?? 0), rev: Number(dauR[0]?.rev ?? 0) };
  const taiMua = { n: Number(tmR[0]?.n ?? 0), rev: Number(tmR[0]?.rev ?? 0) };
  const daDat = donDau.rev + taiMua.rev;

  const sale: DongSale[] = nhanSu
    .map((r) => {
      const messNhan = r.nhan + r.nhanCham;
      return {
        id: r.id,
        name: r.name,
        role: r.role,
        messNhan,
        soDon: r.chot,
        hieuSuat: messNhan > 0 ? Math.round((r.chot / messNhan) * 1000) / 10 : null,
        doanhSo: r.revenue,
      };
    })
    // Chỉ người CÓ hoạt động trong tháng (nhận hoặc bán) — QL/admin không bán hàng thì
    // không chiếm dòng; đủ 14 CSKH mà 8 người 0/0/0 là bảng toàn số 0.
    .filter((r) => r.messNhan > 0 || r.soDon > 0)
    .sort((a, b) => b.doanhSo - a.doanhSo || b.soDon - a.soDon);

  const saleDoanhSoCaoNhat = sale.find((s) => s.doanhSo > 0) ?? null;
  const saleHieuQuaNhat =
    [...sale]
      .filter((s) => s.hieuSuat !== null && s.messNhan >= HIEU_QUA_MESS_TOI_THIEU)
      .sort((a, b) => (b.hieuSuat ?? 0) - (a.hieuSuat ?? 0) || b.doanhSo - a.doanhSo)[0] ??
    null;

  let mucTieuDatBoi: TongKetThang["mucTieuDatBoi"] = null;
  if (mucTieu) {
    let ten: string | null = null;
    if (mucTieu.updatedBy) {
      const u = await db.query.users.findFirst({
        where: (t, { eq: e }) => e(t.id, mucTieu.updatedBy!),
        columns: { displayName: true },
      });
      ten = u?.displayName ?? null;
    }
    mucTieuDatBoi = { ten, luc: mucTieu.updatedAt };
  }

  return {
    tienDo: tinhTienDoThang({ thang, daDat, mucTieu: mucTieu?.doanhThu ?? null, now }),
    donDau,
    taiMua,
    sale,
    saleDoanhSoCaoNhat,
    saleHieuQuaNhat,
    mucTieuDatBoi,
  };
}
