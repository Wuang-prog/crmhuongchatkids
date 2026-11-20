"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit, leadActivities, shippingOrders, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { tienHangDonSql } from "@/lib/tien-hang-don";
import { nhanVienUpsale } from "@/lib/upsale-web";
import { getProjectRole } from "@/lib/scope";

type KetQua = { ok: true } | { ok: false; loi: string };

/**
 * ADMIN GÁN UPSALE (16/11/2026 — chủ: "admin có thể tự gán doanh thu upsale đó cho nhân viên CSKH, Resale"). Đặt người + số tiền upsale
 * của một đơn Nhanh; `nguoiId = null` = bỏ upsale (cả đơn tính là hàng web). Số tiền 0…tiền hàng đơn. Ghi upsale_gan_boi / _luc (sửa
 * đơn sau đó không tính lại theo dòng), nhật ký khách + admin_audit (trước / sau). Admin + QUẢN LÝ CỦA JOB đơn đó (20/11/2026 — chủ:
 * "cấp quyền tài khoản quản lý có thể gán upsale trong mục upsale website").
 */
export async function ganUpsale(input: { orderId: number; nguoiId: number | null; soTien: number }): Promise<KetQua> {
  const u = await requireUser();
  if (u.role !== "admin" && u.role !== "ql") return { ok: false, loi: "Chỉ admin / quản lý được gán doanh thu upsale." };
  const id = Number(input.orderId);
  const r = await db.execute<{ id: number; project_id: number; lead_id: number | null; ma: string | null; tien: string; up: string | null; up_by: number | null }>(sql`
    select s.id, s.project_id, s.lead_id, s.nhanh_order_id as ma, (${tienHangDonSql("s")})::bigint::text as tien, s.tien_upsale::text as up, s.upsale_by as up_by
    from shipping_orders s where s.id = ${id} and s.nhanh_order_id is not null and s.is_mock = false`);
  const don = r.rows[0];
  if (!don) return { ok: false, loi: "Không thấy đơn Nhanh." };
  // QL chỉ gán đơn của job mình là quản lý.
  if (u.role !== "admin") {
    const vt = await getProjectRole(u, Number(don.project_id));
    if (vt !== "ql" && vt !== "project_admin" && vt !== "admin") return { ok: false, loi: "Đơn này thuộc job bạn không quản lý." };
  }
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

/**
 * ADMIN GHÉP ĐƠN WEB VÀO ĐƠN NHANH (16/11/2026 — chủ: khách đặt web 2 lần, sale gộp một đơn Nhanh → ghép 1-1 làm upsale sai). Ghi
 * shipping_orders.web_lead_ids = các đơn web đơn Nhanh này gồm; đơn web đã khai ở đơn Nhanh khác thì gỡ khỏi đơn đó. Danh sách rỗng =
 * bỏ khai (quay về ghép theo SĐT). Chỉ nhận đơn web cùng job, cùng SĐT (9 số cuối) với khách của đơn. CHỈ admin.
 */
export async function ghepDonWeb(input: { orderId: number; leadIds: number[] }): Promise<KetQua> {
  const u = await requireUser();
  if (u.role !== "admin") return { ok: false, loi: "Chỉ admin được ghép đơn web." };
  const id = Number(input.orderId);
  const leadIds = [...new Set((input.leadIds ?? []).map(Number).filter((x) => Number.isInteger(x) && x > 0))].slice(0, 20);
  const r = await db.execute<{ project_id: number; lead_id: number | null; ma: string; sdt: string; cu: number[] | null }>(sql`
    select s.project_id, s.lead_id, s.nhanh_order_id as ma, s.web_lead_ids as cu,
           right(regexp_replace(coalesce(nullif(s.customer_mobile, ''), l.phone, ''), '[^0-9]', '', 'g'), 9) as sdt
    from shipping_orders s left join leads l on l.id = s.lead_id
    where s.id = ${id} and s.nhanh_order_id is not null and s.is_mock = false`);
  const don = r.rows[0];
  if (!don) return { ok: false, loi: "Không thấy đơn Nhanh." };
  let maWeb: string[] = [];
  if (leadIds.length) {
    const w = await db.execute<{ id: number; ma: string | null }>(sql`
      select l.id, l.source_meta->>'web_ma' as ma from leads l
      where l.id = any(${sql.raw(`'{${leadIds.join(",")}}'::int[]`)}) and l.project_id = ${don.project_id}
        and l.source_meta->>'tu_web' = 'true'
        and right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9) = ${don.sdt}`);
    if (w.rows.length !== leadIds.length) return { ok: false, loi: "Có đơn web không thuộc khách của đơn Nhanh này (khác SĐT hoặc khác job)." };
    maWeb = w.rows.map((x) => x.ma ?? `#${x.id}`);
  }
  const mang = sql.raw(`'{${leadIds.join(",")}}'::int[]`);
  await db.transaction(async (tx) => {
    if (leadIds.length) {
      // Một đơn web chỉ thuộc một đơn Nhanh: gỡ khỏi đơn khác đang khai nó.
      await tx.execute(sql`
        update shipping_orders set web_lead_ids = nullif(array(select x from unnest(web_lead_ids) x where x <> all(${mang})), '{}')
        where id <> ${id} and web_lead_ids && ${mang}`);
    }
    await tx.update(shippingOrders).set({ webLeadIds: leadIds.length ? leadIds : null }).where(eq(shippingOrders.id, id));
    if (don.lead_id) {
      await tx.insert(leadActivities).values({
        leadId: don.lead_id,
        userId: u.id,
        type: "note",
        content: leadIds.length ? `Admin ghép đơn Nhanh ${don.ma} gồm đơn web: ${maWeb.join(", ")}.` : `Admin bỏ ghép đơn web của đơn Nhanh ${don.ma} (ghép lại theo SĐT).`,
      });
    }
    await tx.insert(adminAudit).values({ actorUserId: u.id, action: "ghep_don_web", targetType: "shipping_order", targetId: id, detail: { truoc: don.cu, sau: leadIds } });
  });
  revalidatePath("/upsale-web");
  revalidatePath("/don-web");
  revalidatePath("/doanh-thu-ctv");
  return { ok: true };
}
