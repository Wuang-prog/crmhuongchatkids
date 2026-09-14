import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, nhanhSaleMap } from "@/db/schema";

// ════════════════════════════════════════════════════════════════════════════
// ÁP BẢNG "TÊN NHANH ➜ TÀI KHOẢN CRM" LÊN LEAD CHƯA CÓ CHỦ.
//
// Đo 08/09/2026: 17/17 đơn đầu của tháng (40.652.400đ) không thuộc về nhân sự nào trong
// CRM. Đơn đầu về qua đồng bộ Nhanh, mà người lên đơn bên Nhanh không có tài khoản CRM
// nên `assigned_to` để trống — doanh số theo người, bảng xếp hạng, thưởng đều thiếu hẳn
// phần đơn đầu mà không có dấu hiệu nào.
//
// Một hàm dùng chung ở HAI nơi, để hai đường không bao giờ lệch luật:
//   • cuối mỗi lần đồng bộ Nhanh  → đơn mới về là gán đúng người ngay;
//   • lúc quản lý bấm gán ở /sales → gán bù cho đơn cũ, thấy kết quả tức thì.
//
// CHỈ chạm vào lead `assigned_to IS NULL`. Lead đã có người giữ thì không đụng — bảng
// map là để LẤP CHỖ TRỐNG, không phải để giành khách của ai.
// ════════════════════════════════════════════════════════════════════════════

/**
 * @param projectId  job cần áp
 * @param chiTen     chỉ áp cho đúng một tên Nhanh (bỏ trống = mọi tên đã map)
 * @returns số lead vừa được gán
 */
export async function apDungMapNhanhSale(
  projectId: number,
  chiTen?: string,
): Promise<number> {
  const dsMap = await db.query.nhanhSaleMap.findMany({
    where: chiTen
      ? and(
          eq(nhanhSaleMap.projectId, projectId),
          eq(nhanhSaleMap.tenNhanh, chiTen),
        )
      : eq(nhanhSaleMap.projectId, projectId),
  });
  if (dsMap.length === 0) return 0;

  const now = new Date();
  let tong = 0;
  for (const m of dsMap) {
    const rows = await db
      .update(leads)
      .set({ assignedTo: m.userId, assignedAt: now, updatedAt: now })
      .where(
        and(
          eq(leads.projectId, projectId),
          isNull(leads.assignedTo),
          sql`${leads.sourceMeta}->>'nhanh_sale' = ${m.tenNhanh}`,
        ),
      )
      .returning({ id: leads.id });
    tong += rows.length;
  }
  return tong;
}
