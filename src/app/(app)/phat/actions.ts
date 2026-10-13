"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { projectMembers } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { docDiem, tienCuaDiem } from "@/lib/thuong";
import { LOAI_LOI } from "@/lib/phat";
import { guiThongBao } from "@/lib/thong-bao/gui";
import { formatMoney } from "@/lib/format";

type KetQua = { ok: true } | { ok: false; error: string };

/** Phạt (14/10/2026): CHỈ admin ghi / xoá — trừ điểm là trừ tiền thật, như Thưởng. */
export async function phatNhanSu(input: { projectId: number; userId: number; diem: string; loai: string; lyDo: string }): Promise<KetQua> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Chỉ admin mới trừ điểm được." };
  const projectId = Number(input.projectId);
  const userId = Number(input.userId);
  if (!Number.isInteger(projectId) || !Number.isInteger(userId)) return { ok: false, error: "Chọn người bị trừ điểm." };
  const diem = docDiem(input.diem);
  if (diem == null) return { ok: false, error: "Số điểm không hợp lệ (số nguyên dương, 100 điểm = 100.000₫)." };
  const loai = (LOAI_LOI as readonly string[]).includes(input.loai) ? input.loai : null;
  const lyDo = (input.lyDo ?? "").trim().slice(0, 500);
  if (lyDo.length < 3) return { ok: false, error: "Ghi lý do trừ điểm." };
  const tv = await db
    .select({ u: projectMembers.userId })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .limit(1);
  if (tv.length === 0) return { ok: false, error: "Người này không thuộc job." };

  await db.execute(sql`
    insert into diem_phat (project_id, user_id, diem, loai, ly_do, created_by)
    values (${projectId}, ${userId}, ${diem}, ${loai}, ${lyDo}, ${user.id})`);
  await guiThongBao(
    [
      {
        userId,
        noiDung: {
          tieuDe: `Bạn bị trừ ${diem.toLocaleString("vi-VN")} điểm`,
          noiDung: `${loai ? `${loai}: ` : ""}${lyDo} (= ${formatMoney(tienCuaDiem(diem))})`,
          url: "/phat",
          tag: `phat-${Date.now()}`,
        },
      },
    ],
    null,
  ).catch((e) => console.error("[phat] gửi thông báo lỗi", e));
  revalidatePath("/phat");
  revalidatePath("/thuong");
  return { ok: true };
}

export async function xoaPhat(input: { projectId: number; id: number }): Promise<KetQua> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Chỉ admin mới xoá được." };
  await db.execute(sql`delete from diem_phat where id = ${Number(input.id)} and project_id = ${Number(input.projectId)}`);
  revalidatePath("/phat");
  revalidatePath("/thuong");
  return { ok: true };
}
