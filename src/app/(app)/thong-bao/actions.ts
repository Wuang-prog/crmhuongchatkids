"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { pushDangKy, thongBaoCaiDat } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import type { LoaiThongBao } from "@/lib/thong-bao/noi-dung";

const COT: Record<LoaiThongBao, "tinMoi" | "chiaKhach" | "viecHomNay" | "henGoi" | "donHoan" | "donMoi"> = {
  tin_moi: "tinMoi",
  chia_khach: "chiaKhach",
  viec_hom_nay: "viecHomNay",
  hen_goi: "henGoi",
  don_hoan: "donHoan",
  don_moi: "donMoi",
};

export async function datLoaiThongBao(loai: LoaiThongBao, bat: boolean) {
  const user = await requireUser();
  const cot = COT[loai];
  if (!cot) return { ok: false as const };
  await db
    .insert(thongBaoCaiDat)
    .values({ userId: user.id, [cot]: bat })
    .onConflictDoUpdate({
      target: thongBaoCaiDat.userId,
      set: { [cot]: bat, updatedAt: new Date() },
    });
  revalidatePath("/thong-bao");
  return { ok: true as const };
}

/** Gỡ một máy khỏi danh sách nhận (máy cũ, máy mất). Chỉ máy của chính mình. */
export async function goMay(id: number) {
  const user = await requireUser();
  const may = await db.query.pushDangKy.findFirst({ where: eq(pushDangKy.id, id) });
  if (!may || may.userId !== user.id) return { ok: false as const };
  await db.delete(pushDangKy).where(eq(pushDangKy.id, id));
  revalidatePath("/thong-bao");
  return { ok: true as const };
}
