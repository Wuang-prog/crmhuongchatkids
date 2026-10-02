"use server";

import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { nhanhProducts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { laVanPhong } from "@/lib/vai-tro";
import { dongBoSanPhamNgay } from "@/lib/nhanh-product-sync";

/**
 * NÚT "CẬP NHẬT MÃ MỚI TỪ NHANH" trong ô chọn sản phẩm (02/10/2026 — chủ: mã SP mới tạo trên
 * Nhanh phải lên CRM ngay để sale chốt + lên đơn). Kéo lại danh mục ngay; nhiều người bấm
 * cùng lúc chỉ chạy 1 lượt, vừa cập nhật dưới 1 phút thì báo luôn (lib/nhanh-product-sync.ts).
 */
export async function capNhatDanhMucSanPham(): Promise<{ ok: boolean; thongBao: string }> {
  const user = await requireUser();
  if (laVanPhong(user.role)) return { ok: false, thongBao: "Tài khoản này không lên đơn." };
  const dem = async () =>
    Number((await db.select({ n: count() }).from(nhanhProducts).where(eq(nhanhProducts.active, true)))[0]?.n ?? 0);
  const truoc = await dem();
  const kq = await dongBoSanPhamNgay(60_000);
  if ("boQua" in kq && kq.boQua) {
    return { ok: true, thongBao: "Danh mục vừa cập nhật dưới 1 phút trước — đã là mới nhất." };
  }
  const k = kq as Exclude<typeof kq, { boQua: true }>;
  if (!k.ok && k.soSanPham === 0) return { ok: false, thongBao: `Nhanh báo lỗi: ${k.loi ?? "không rõ"}` };
  const moi = (await dem()) - truoc;
  return {
    ok: true,
    thongBao: moi > 0 ? `Đã cập nhật — thêm ${moi} sản phẩm mới.` : "Đã cập nhật danh mục từ Nhanh (không có mã mới).",
  };
}
