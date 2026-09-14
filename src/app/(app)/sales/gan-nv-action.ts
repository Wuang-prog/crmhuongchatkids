"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, nhanhSaleMap, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole, vaiTroDat } from "@/lib/scope";
import { apDungMapNhanhSale } from "@/lib/nhanh-sale-map";

/**
 * GÁN TÊN NGƯỜI LÊN ĐƠN BÊN NHANH VÀO MỘT TÀI KHOẢN CRM.
 *
 * Vì sao cần (đo 08/09/2026): tháng 9 có 17/17 đơn đầu — 40.652.400đ — không thuộc về
 * nhân sự nào trong CRM, vì đơn đầu về qua đồng bộ Nhanh còn người lên đơn bên Nhanh
 * không có tài khoản CRM. Doanh số theo người, bảng xếp hạng và thưởng đều mất phần đơn
 * đầu mà không có dấu hiệu gì.
 *
 * Bấm gán làm HAI việc:
 *   1. Ghi vào `nhanh_sale_map` để LẦN SAU đồng bộ tự gán đúng người.
 *   2. GÁN BÙ ngay cho những đơn CŨ mang đúng tên đó mà chưa thuộc về ai — nếu không,
 *      quản lý bấm xong nhìn báo cáo vẫn y nguyên và tưởng nút hỏng.
 *
 * Chỉ đụng vào lead `assigned_to IS NULL`: không cướp khách của người đang giữ.
 */

export type GanNvResult =
  | { ok: true; ganBu: number; ten: string }
  | { ok: false; error: string };

export async function ganNvNhanh(input: {
  projectId: number;
  tenNhanh: string;
  /** null = gỡ liên kết. */
  userId: number | null;
}): Promise<GanNvResult> {
  const user = await requireUser();
  const vaiTro = await getProjectRole(user, input.projectId);
  if (!vaiTroDat(vaiTro, ["project_admin", "ql"])) {
    return { ok: false, error: "Chỉ quản lý job mới gán được nhân sự." };
  }

  const tenNhanh = input.tenNhanh.trim();
  if (!tenNhanh) return { ok: false, error: "Thiếu tên nhân viên bên Nhanh." };

  /** Điều kiện nhận diện đơn của đúng người này, trong đúng job này. */
  const cungTen = and(
    eq(leads.projectId, input.projectId),
    sql`${leads.sourceMeta}->>'nhanh_sale' = ${tenNhanh}`,
  );

  // ── GỠ LIÊN KẾT ────────────────────────────────────────────────────────────
  if (input.userId == null) {
    const cu = await db.query.nhanhSaleMap.findFirst({
      where: and(
        eq(nhanhSaleMap.projectId, input.projectId),
        eq(nhanhSaleMap.tenNhanh, tenNhanh),
      ),
    });
    if (!cu) return { ok: true, ganBu: 0, ten: tenNhanh };

    // Chỉ trả về "chưa gán" đúng những lead do CHÍNH lần gán này tạo ra: cùng tên Nhanh
    // và đang đứng tên đúng người đã map. Lead ai đó chia tay vẫn giữ nguyên.
    const tra = await db
      .update(leads)
      .set({ assignedTo: null, updatedAt: new Date() })
      .where(and(cungTen, eq(leads.assignedTo, cu.userId)))
      .returning({ id: leads.id });

    await db
      .delete(nhanhSaleMap)
      .where(eq(nhanhSaleMap.id, cu.id));

    revalidatePath("/sales");
    return { ok: true, ganBu: tra.length, ten: tenNhanh };
  }

  // ── GÁN ────────────────────────────────────────────────────────────────────
  const nv = await db.query.users.findFirst({
    where: eq(users.id, input.userId),
  });
  if (!nv || !nv.active) {
    return { ok: false, error: "Tài khoản không tồn tại hoặc đã khoá." };
  }

  await db
    .insert(nhanhSaleMap)
    .values({
      projectId: input.projectId,
      tenNhanh,
      userId: nv.id,
      mappedBy: user.id,
    })
    .onConflictDoUpdate({
      target: [nhanhSaleMap.projectId, nhanhSaleMap.tenNhanh],
      set: { userId: nv.id, mappedBy: user.id },
    });

  // Gán bù cho đơn CŨ bằng ĐÚNG hàm mà lúc đồng bộ dùng — một luật, một chỗ sửa.
  const soGanBu = await apDungMapNhanhSale(input.projectId, tenNhanh);

  if (soGanBu > 0) {
    // Ghi nhật ký trên chính những lead vừa đổi chủ, để sau này truy được vì sao.
    const vuaGan = await db
      .select({ id: leads.id })
      .from(leads)
      .where(and(cungTen, eq(leads.assignedTo, nv.id)));
    await db.insert(leadActivities).values(
      vuaGan.map((l) => ({
        leadId: l.id,
        userId: user.id,
        type: "chia" as const,
        content: `Gán về ${nv.displayName} — đơn Nhanh ghi người bán "${tenNhanh}"`,
      })),
    );
  }

  revalidatePath("/sales");
  return { ok: true, ganBu: soGanBu, ten: tenNhanh };
}
