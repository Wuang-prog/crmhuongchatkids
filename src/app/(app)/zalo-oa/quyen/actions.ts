"use server";

import { revalidatePath } from "next/cache";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { DUONG_ZALO, VAI_TRO_KHONG_ZALO } from "@/lib/quyen-zalo-oa";

type KetQua = { ok: true } | { ok: false; loi: string };

/** Bật / tắt quyền xem Zalo OA cho một nhân viên — CHỈ admin hệ thống. */
export async function datQuyenZaloOA(input: { userId: number; bat: boolean }): Promise<KetQua> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, loi: "Chỉ admin được phân quyền Zalo OA." };
  const id = Number(input?.userId);
  if (!Number.isInteger(id)) return { ok: false, loi: "Thiếu nhân viên." };
  const u = await db.query.users.findFirst({ where: eq(users.id, id), columns: { id: true, role: true } });
  if (!u) return { ok: false, loi: "Không thấy nhân viên." };
  if ((VAI_TRO_KHONG_ZALO as readonly string[]).includes(u.role)) {
    return { ok: false, loi: "Vai trò kế toán / kho không xem Zalo OA." };
  }
  await db.update(users).set({ xemZaloOa: Boolean(input.bat) }).where(eq(users.id, id));
  await db.insert(adminAudit).values({
    actorUserId: me.id,
    action: input.bat ? "bat_quyen_zalo_oa" : "tat_quyen_zalo_oa",
    targetType: "users",
    targetId: id,
    detail: {},
  });
  revalidatePath(`${DUONG_ZALO}/quyen`);
  return { ok: true };
}

/** Bật / tắt cho nhiều người một lần. */
export async function datQuyenZaloOANhieu(input: { userIds: number[]; bat: boolean }): Promise<KetQua> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, loi: "Chỉ admin được phân quyền Zalo OA." };
  const ids = [...new Set((input?.userIds ?? []).map(Number))].filter(Number.isInteger).slice(0, 500);
  if (!ids.length) return { ok: false, loi: "Chưa chọn ai." };
  const hop = await db.query.users.findMany({ where: inArray(users.id, ids), columns: { id: true, role: true } });
  const duoc = hop.filter((u) => !(VAI_TRO_KHONG_ZALO as readonly string[]).includes(u.role)).map((u) => u.id);
  if (!duoc.length) return { ok: false, loi: "Không có ai hợp lệ." };
  await db.update(users).set({ xemZaloOa: Boolean(input.bat) }).where(inArray(users.id, duoc));
  await db.insert(adminAudit).values({
    actorUserId: me.id,
    action: input.bat ? "bat_quyen_zalo_oa" : "tat_quyen_zalo_oa",
    targetType: "users",
    targetId: 0,
    detail: { userIds: duoc },
  });
  revalidatePath(`${DUONG_ZALO}/quyen`);
  return { ok: true };
}
