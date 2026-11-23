import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { guiThongBao } from "@/lib/thong-bao/gui";
import { tbDonMoi } from "@/lib/thong-bao/noi-dung";

/**
 * ĐƠN MỚI LÊN CRM → BÁO ADMIN (23/11/2026 — chủ: "các đơn lên CRM từ các tài khoản khác sẽ được thông báo cho tài khoản admin
 * qua CRM trên điện thoại và máy tính"). Gọi sau khi lên đơn Nhanh THÀNH CÔNG (ship-actions, trong after()). Người nhận = mọi
 * tài khoản admin đang hoạt động, TRỪ chính người lên đơn. Admin tắt được ở trang Thông báo (loại "don_moi").
 * Lỗi chỉ ghi log — không bao giờ làm hỏng việc lên đơn.
 */
export async function baoDonMoiChoAdmin(v: {
  nguoiLenId: number;
  nguoiLen: string;
  projectId: number;
  maNhanh: string;
  tenKhach: string | null;
  soSanPham: number;
}): Promise<void> {
  try {
    const r = await db.execute<{ id: number; admins: number[] | null; job: string | null }>(sql`
      select
        (select id from shipping_orders where nhanh_order_id = ${v.maNhanh} order by id desc limit 1) as id,
        (select array_agg(id) from users where role = 'admin' and active and id <> ${v.nguoiLenId}) as admins,
        (select name from projects where id = ${v.projectId}) as job`);
    const x = r.rows[0];
    const admins = (x?.admins ?? []).map(Number);
    if (!x?.id || admins.length === 0) return;
    const noiDung = tbDonMoi({
      orderId: Number(x.id),
      maNhanh: v.maNhanh,
      nguoiLen: v.nguoiLen,
      tenKhach: v.tenKhach,
      job: x.job,
      soSanPham: v.soSanPham,
    });
    await guiThongBao(admins.map((userId) => ({ userId, noiDung })), "don_moi");
  } catch (e) {
    console.error("[thong-bao] báo đơn mới lỗi", v.maNhanh, e);
  }
}
