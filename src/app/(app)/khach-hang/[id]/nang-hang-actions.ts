"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { hangThanhVien, timHangTv } from "@/lib/hang-thanh-vien";
import { layDsHangTv } from "@/lib/hang-thanh-vien-db";

/**
 * ADMIN NÂNG HẠNG THÀNH VIÊN CHO MỘT KHÁCH (30/09/2026 — chủ: "nút nâng hạng khách hàng cho
 * bất kì cá nhân nào tôi mong muốn. Chỉ tài khoản admin").
 *
 * `khoa` = mã hạng muốn nâng lên; null = BỎ nâng hạng (về hạng theo tổng mua). Ghi cho MỌI
 * hồ sơ cùng SĐT trong job (cùng phạm vi với tong_mua) — nếu không, khách có 2 hồ sơ sẽ
 * hiện 2 hạng khác nhau. Mỗi lần đổi ghi 1 dòng nhật ký vào hồ sơ đang mở.
 */
export async function nangHangThanhVien(input: {
  leadId: number;
  khoa: string | null;
  lyDo: string;
}): Promise<{ ok: true } | { ok: false; loi: string }> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, loi: "Chỉ admin được nâng hạng khách." };
  const lead = await db.query.leads.findFirst({
    where: eq(leads.id, Number(input.leadId)),
    columns: { id: true, projectId: true, phone: true, tongMua: true, hangTvGhiDe: true },
  });
  if (!lead) return { ok: false, loi: "Không thấy khách." };

  const ds = await layDsHangTv();
  const lyDo = input.lyDo.trim().slice(0, 300);
  let hang = null as ReturnType<typeof timHangTv>;
  if (input.khoa) {
    hang = timHangTv(input.khoa, ds);
    if (!hang) return { ok: false, loi: "Hạng không tồn tại." };
    const theoTien = hangThanhVien(lead.tongMua, ds);
    if (theoTien && theoTien.tu >= hang.tu) {
      return { ok: false, loi: `Khách đã đạt ${theoTien.ten} theo tổng mua — chọn hạng cao hơn.` };
    }
  }

  const duoi = (lead.phone ?? "").replace(/\D/g, "").slice(-9);
  const cungKhach =
    duoi.length === 9
      ? and(
          eq(leads.projectId, lead.projectId),
          sql`right(regexp_replace(coalesce(${leads.phone}, ''), '[^0-9]', '', 'g'), 9) = ${duoi}`,
        )
      : eq(leads.id, lead.id);
  await db
    .update(leads)
    .set(
      hang
        ? { hangTvGhiDe: hang.khoa, hangTvGhiDeLyDo: lyDo || null, hangTvGhiDeBoi: user.id, hangTvGhiDeLuc: new Date() }
        : { hangTvGhiDe: null, hangTvGhiDeLyDo: null, hangTvGhiDeBoi: null, hangTvGhiDeLuc: null },
    )
    .where(cungKhach);

  const cu = timHangTv(lead.hangTvGhiDe, ds);
  await db.insert(leadActivities).values({
    leadId: lead.id,
    userId: user.id,
    type: "note",
    content: hang
      ? `Nâng hạng thành viên lên ${hang.ten} (giảm ${hang.giam}%)${lyDo ? ` — ${lyDo}` : ""}`
      : `Bỏ nâng hạng thành viên${cu ? ` ${cu.ten}` : ""} — về hạng theo tổng mua${lyDo ? ` — ${lyDo}` : ""}`,
  });
  revalidatePath(`/khach-hang/${lead.id}`);
  revalidatePath("/khach-hang");
  return { ok: true };
}
