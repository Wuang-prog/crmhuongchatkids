"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { nhanhSettings } from "@/db/schema";
import { requireUser } from "@/lib/auth";

type Result = { ok: true } | { ok: false; error: string };

/**
 * Lưu cấu hình Nhanh cấp project (admin). Chỉ 1 dòng / project (unique projectId) → upsert.
 * - sourceDefault: nguồn đơn Nhanh (công ty chốt cố định "TLsale").
 * - staffName: tên mã NV Nhanh (để tra id); staffId: id NV thật (số, từ /api/user/index).
 */
export async function saveNhanhConfig(input: {
  projectId: number;
  sourceDefault: string;
  staffName: string;
  staffId: string;
}): Promise<Result> {
  const actor = await requireUser();
  if (actor.role !== "admin") {
    return { ok: false, error: "Chỉ admin được sửa cấu hình Nhanh." };
  }
  const projectId = Number(input.projectId);
  if (!Number.isInteger(projectId) || projectId <= 0) {
    return { ok: false, error: "Project không hợp lệ." };
  }
  const sourceDefault = input.sourceDefault.trim() || "TLsale";
  const staffName = input.staffName.trim() || "TLsale";
  const staffIdRaw = input.staffId.trim();
  if (staffIdRaw && !/^\d{1,15}$/.test(staffIdRaw)) {
    return { ok: false, error: "Mã NV Nhanh (id) chỉ gồm chữ số." };
  }
  const staffId = staffIdRaw || null;

  const existing = await db.query.nhanhSettings.findFirst({
    where: eq(nhanhSettings.projectId, projectId),
  });
  if (existing) {
    await db
      .update(nhanhSettings)
      .set({
        sourceDefault,
        nhanhStaffName: staffName,
        nhanhStaffId: staffId,
        updatedBy: actor.id,
        updatedAt: new Date(),
      })
      .where(eq(nhanhSettings.projectId, projectId));
  } else {
    await db.insert(nhanhSettings).values({
      projectId,
      sourceDefault,
      nhanhStaffName: staffName,
      nhanhStaffId: staffId,
      updatedBy: actor.id,
    });
  }
  revalidatePath("/projects");
  return { ok: true };
}
