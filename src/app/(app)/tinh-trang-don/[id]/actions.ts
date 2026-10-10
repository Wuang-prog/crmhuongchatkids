"use server";

import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { capNhatMotDonTuNhanh } from "@/lib/nhanh-order-status";
import { dkDonCuaNguoi } from "@/lib/doanh-thu-team";
import { docNhanSuBanHang } from "@/lib/so-lieu-ban-hang";

/** "Cập nhật từ Nhanh" ở chi tiết đơn (10/10/2026) — cùng quyền xem với trang. */
export async function capNhatDonTuNhanh(id: number): Promise<{ ok: true; thongBao: string } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!["admin", "ql", "sale_page", "resale", "cskh"].includes(user.role)) return { ok: false, error: "Không đủ quyền." };
  const goc = (
    await db.execute<{ project_id: number; ma: string | null }>(
      sql`select project_id, nhanh_order_id as ma from shipping_orders where id = ${id} and is_mock = false`,
    )
  ).rows[0];
  if (!goc?.ma) return { ok: false, error: "Không tìm thấy đơn Nhanh." };
  const pid = Number(goc.project_id);
  if (user.role === "ql") {
    const tv = await db.execute<{ c: number }>(sql`select count(*)::int as c from project_members where project_id = ${pid} and user_id = ${user.id}`);
    if (!Number(tv.rows[0]?.c)) return { ok: false, error: "Bạn không thuộc job này." };
  } else if (user.role !== "admin") {
    const ds = await docNhanSuBanHang(pid);
    const dong = ds.find((d) => d.userId === user.id);
    const cua = await db.execute<{ c: number }>(
      sql`select count(*)::int as c from shipping_orders s where s.id = ${id} and ${dkDonCuaNguoi(dong ? [dong] : [], "s", user.id)}`,
    );
    if (!Number(cua.rows[0]?.c)) return { ok: false, error: "Không phải đơn của bạn." };
  }
  const kq = await capNhatMotDonTuNhanh(goc.ma);
  if (kq === "khong_co") return { ok: false, error: "CRM không có đơn này." };
  if (kq === "khong_hoi_duoc") return { ok: false, error: "Không hỏi được Nhanh lúc này — thử lại sau ít phút." };
  revalidatePath(`/tinh-trang-don/${id}`);
  return { ok: true, thongBao: kq.trangThaiMoi ? "Đã cập nhật — trạng thái mới từ Nhanh" : "Đã cập nhật bản mới nhất từ Nhanh" };
}
