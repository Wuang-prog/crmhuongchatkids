"use server";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { careTasks } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole } from "@/lib/scope";
import { docChiTietViec, type ChiTietViec } from "@/lib/viec-hom-nay";

/**
 * Mở một việc chăm — quyền kiểm ở máy chủ (docChiTietViec): nhân viên chỉ mở được việc
 * của khách mình phụ trách, đổi ID cũng không xem được việc người khác.
 */
export async function layChiTietViec(taskId: number): Promise<ChiTietViec | null> {
  const user = await requireUser();
  if (!Number.isInteger(taskId)) return null;
  const t = await db.query.careTasks.findFirst({
    where: eq(careTasks.id, taskId),
    columns: { projectId: true },
  });
  if (!t) return null;
  const vaiTro = await getProjectRole(user, t.projectId);
  return docChiTietViec({ user, vaiTro, taskId });
}
