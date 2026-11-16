"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit, leadActivities, shippingOrders, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { tienHangDonSql } from "@/lib/tien-hang-don";
import { nhanVienUpsale } from "@/lib/upsale-web";

type KetQua = { ok: true } | { ok: false; loi: string };

/**
 * ADMIN GÁN UPSALE (16/11/2026 — chủ: "admin có thể tự gán doanh thu upsale đó cho nhân viên CSKH, Resale"). Đặt người + số tiền upsale
 * của một đơn Nhanh; `nguoiId = null` = bỏ upsale (cả đơn tính là hàng web). Số tiền 0…tiền hàng đơn. Ghi upsale_gan_boi / _luc (sửa
 * đơn sau đó không tính lại theo dòng), nhật ký khách + admin_audit (trước / sau). CHỈ admin.
 */
export async function ganUpsale(input: { orderId: number; nguoiId: number | null; soTien: number }): Promise<KetQua> {
  const u = await requireUser();
  if (u.role !== "admin") return { ok: false, loi: "Chỉ admin được gán doanh thu upsale." };
  const id = Number(input.orderId);
  const r = await db.execute<{ id: number; project_id: number; lead_id: number | null; ma: string | null; tien: string; up: string | null; up_by: number | null }>(sql`
    select s.id, s.project_id, s.lead_id, s.nhanh_order_id as ma, (${tienHangDonSql("s")})::bigint::text as tien, s.tien_upsale::text as up, s.upsale_by as up_by
    from shipping_orders s where s.id = ${id} and s.nhanh_order_id is not null and s.is_mock = false`);
  const don = r.rows[0];
  if (!don) return { ok: false, loi: "Không thấy đơn Nhanh." };
  const tienHang = Math.max(0, Number(don.tien) || 0);
  let soTien = 0;
  let nguoi: { id: number; ten: string } | null = null;
  if (input.nguoiId != null) {
    soTien = Math.round(Number(input.soTien));
    if (!Number.isFinite(soTien) || soTien <= 0) return { ok: false, loi: "Nhập số tiền upsale lớn hơn 0 (hoặc chọn \"Không upsale\")." };
    if (soTien > tienHang) return { ok: false, loi: `Upsale không được lớn hơn tiền hàng của đơn (${tienHang.toLocaleString("vi-VN")}đ).` };
    const ds = await nhanVienUpsale(Number(don.project_id));
    const x = ds.find((n) => n.id === Number(input.nguoiId));
    if (!x) return { ok: false, loi: "Nhân viên không phải CSKH / Resale đang làm trong job này." };
    nguoi = { id: x.id, ten: x.ten };
  }
  const truoc = { tienUpsale: don.up == null ? null : Number(don.up), upsaleBy: don.up_by };
  const sau = { tienUpsale: nguoi ? soTien : null, upsaleBy: nguoi?.id ?? null };
  const tenCu = don.up_by ? (await db.query.users.findFirst({ where: eq(users.id, don.up_by), columns: { displayName: true } }))?.displayName : null;
  await db.transaction(async (tx) => {
    await tx
      .update(shippingOrders)
      .set({ tienUpsale: sau.tienUpsale, upsaleBy: sau.upsaleBy, upsaleGanBoi: u.id, upsaleGanLuc: new Date() })
      .where(eq(shippingOrders.id, id));
    if (don.lead_id) {
      await tx.insert(leadActivities).values({
        leadId: don.lead_id,
        userId: u.id,
        type: "note",
        content: nguoi
          ? `Admin gán upsale đơn ${don.ma}: ${soTien.toLocaleString("vi-VN")}đ cho ${nguoi.ten}${truoc.tienUpsale ? ` (trước: ${truoc.tienUpsale.toLocaleString("vi-VN")}đ${tenCu ? ` – ${tenCu}` : ""})` : ""}.`
          : `Admin bỏ upsale đơn ${don.ma}${truoc.tienUpsale ? ` (trước: ${truoc.tienUpsale.toLocaleString("vi-VN")}đ${tenCu ? ` – ${tenCu}` : ""})` : ""} — cả đơn tính hàng web.`,
      });
    }
    await tx.insert(adminAudit).values({ actorUserId: u.id, action: "gan_upsale", targetType: "shipping_order", targetId: id, detail: { truoc, sau } });
  });
  revalidatePath("/upsale-web");
  return { ok: true };
}
