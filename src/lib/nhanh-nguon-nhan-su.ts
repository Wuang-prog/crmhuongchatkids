import "server-only";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { nhanhNguonNhanSu, shippingOrders, users, type User } from "@/db/schema";
import { hideWholesaleByLeadCond } from "@/lib/wholesale";
import { lechNguon, nguonCrmGui, type DonLechNguon } from "@/lib/nguon-don-lech";

// ════════════════════════════════════════════════════════════════════════════
// NGUỒN ĐƠN + MÃ NV NHANH THEO TỪNG NGƯỜI, và ĐỐI CHIẾU nguồn Nhanh ghi nhận.
// Xem chú thích bảng `nhanh_nguon_nhan_su` trong schema và lib/nguon-don-lech.ts.
// ════════════════════════════════════════════════════════════════════════════

export type NguonNhanSu = {
  userId: number;
  trafficSource: string;
  trafficSourceId: number | null;
  nhanhSaleId: number | null;
};

/** Ghi đè nguồn/NV cho MỘT người trong một job. null = người đó dùng nguồn chung. */
export async function docNguonNhanSu(
  projectId: number,
  userId: number,
): Promise<NguonNhanSu | null> {
  const r = await db.query.nhanhNguonNhanSu.findFirst({
    where: and(
      eq(nhanhNguonNhanSu.projectId, projectId),
      eq(nhanhNguonNhanSu.userId, userId),
    ),
  });
  return r
    ? {
        userId: r.userId,
        trafficSource: r.trafficSource,
        trafficSourceId: r.trafficSourceId,
        nhanhSaleId: r.nhanhSaleId,
      }
    : null;
}

export type DongNguonNhanSu = NguonNhanSu & {
  name: string;
  role: User["role"];
  updatedAt: Date;
  updatedByName: string | null;
};

/** Toàn bộ ghi đè của một job — cho màn cấu hình. */
export async function dsNguonNhanSu(projectId: number): Promise<DongNguonNhanSu[]> {
  // `users` xuất hiện HAI lần (chủ dòng + người sửa) → phải alias, nếu không Postgres
  // không biết `display_name` là của ai.
  const nguoiSua = alias(users, "nguoi_sua");
  const rows = await db
    .select({
      userId: nhanhNguonNhanSu.userId,
      trafficSource: nhanhNguonNhanSu.trafficSource,
      trafficSourceId: nhanhNguonNhanSu.trafficSourceId,
      nhanhSaleId: nhanhNguonNhanSu.nhanhSaleId,
      updatedAt: nhanhNguonNhanSu.updatedAt,
      name: users.displayName,
      role: users.role,
      updatedByName: nguoiSua.displayName,
    })
    .from(nhanhNguonNhanSu)
    .innerJoin(users, eq(users.id, nhanhNguonNhanSu.userId))
    .leftJoin(nguoiSua, eq(nguoiSua.id, nhanhNguonNhanSu.updatedBy))
    .where(eq(nhanhNguonNhanSu.projectId, projectId))
    .orderBy(users.displayName);
  return rows.map((x) => ({
    userId: x.userId,
    trafficSource: x.trafficSource,
    trafficSourceId: x.trafficSourceId,
    nhanhSaleId: x.nhanhSaleId,
    name: x.name,
    role: x.role,
    updatedAt: x.updatedAt,
    updatedByName: x.updatedByName,
  }));
}

export async function datNguonNhanSu(v: {
  projectId: number;
  userId: number;
  trafficSource: string;
  trafficSourceId: number | null;
  nhanhSaleId: number | null;
  actorId: number;
}): Promise<void> {
  await db
    .insert(nhanhNguonNhanSu)
    .values({
      projectId: v.projectId,
      userId: v.userId,
      trafficSource: v.trafficSource,
      trafficSourceId: v.trafficSourceId,
      nhanhSaleId: v.nhanhSaleId,
      updatedBy: v.actorId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [nhanhNguonNhanSu.projectId, nhanhNguonNhanSu.userId],
      set: {
        trafficSource: v.trafficSource,
        trafficSourceId: v.trafficSourceId,
        nhanhSaleId: v.nhanhSaleId,
        updatedBy: v.actorId,
        updatedAt: new Date(),
      },
    });
}

export async function xoaNguonNhanSu(projectId: number, userId: number): Promise<void> {
  await db
    .delete(nhanhNguonNhanSu)
    .where(
      and(
        eq(nhanhNguonNhanSu.projectId, projectId),
        eq(nhanhNguonNhanSu.userId, userId),
      ),
    );
}

/**
 * ĐƠN CRM MÀ NHANH ĐANG GHI NGUỒN KHÁC với nguồn CRM gửi — dấu hiệu đơn bị sửa trên
 * Nhanh sau khi tạo. Chỉ xét đơn thật, do người trong CRM lên, còn đọc được cả hai vế.
 *
 * BẮT BUỘC truyền `user` để lọc khách sỉ, giống `donKetLau` — cảnh báo cũng là một chỗ
 * tên khách lọt ra màn hình của QL.
 */
export async function donLechNguon(
  user: Pick<User, "role">,
  soNgay = 45,
  gioiHan = 50,
): Promise<DonLechNguon[]> {
  const rows = await db
    .select({
      id: shippingOrders.id,
      leadId: shippingOrders.leadId,
      nhanhOrderId: shippingOrders.nhanhOrderId,
      customerName: shippingOrders.customerName,
      createdAt: shippingOrders.createdAt,
      rawRequest: shippingOrders.rawRequest,
      nhanhTrafficSource: shippingOrders.nhanhTrafficSource,
      nguoiLen: users.displayName,
    })
    .from(shippingOrders)
    .leftJoin(users, eq(users.id, shippingOrders.createdBy))
    .where(
      and(
        eq(shippingOrders.isMock, false),
        isNotNull(shippingOrders.createdBy),
        isNotNull(shippingOrders.nhanhTrafficSource),
        sql`${shippingOrders.createdAt} >= now() - interval '${sql.raw(String(soNgay))} days'`,
        hideWholesaleByLeadCond(user, shippingOrders.leadId),
      ),
    )
    .orderBy(desc(shippingOrders.createdAt))
    .limit(500);

  const ra: DonLechNguon[] = [];
  for (const o of rows) {
    const gui = nguonCrmGui(o.rawRequest);
    const ghi = o.nhanhTrafficSource;
    if (!lechNguon(gui, ghi)) continue;
    ra.push({
      id: o.id,
      leadId: o.leadId,
      nhanhOrderId: o.nhanhOrderId,
      customerName: o.customerName,
      createdAt: o.createdAt.toISOString(),
      nguoiLen: o.nguoiLen,
      guiDi: gui!,
      nhanhGhi: ghi!,
    });
    if (ra.length >= gioiHan) break;
  }
  return ra;
}
