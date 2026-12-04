"use server";

import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import { datKhachSpam } from "@/lib/khach-dang-cho";

/**
 * KHÁCH SPAM (04/12/2026, chủ: "loại bỏ thông báo tin nhắn đó vì có những khách spam"). Ai vào được
 * trang Khách đang chờ (thành viên job) đều đánh dấu / khôi phục được — bấm nhầm thì khôi phục ở cuối trang.
 */
export async function danhDauSpam(id: number, spam: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!["admin", "ql", "sale_page", "cskh", "resale"].includes(user.role)) return { ok: false, error: "Không có quyền." };
  if (!Number.isInteger(id)) return { ok: false, error: "Dữ liệu không hợp lệ." };
  const r = await db.execute<{ project_id: number }>(sql`select project_id from conversations where id = ${id}`);
  const pid = r.rows[0] ? Number(r.rows[0].project_id) : null;
  if (pid == null) return { ok: false, error: "Không tìm thấy hội thoại." };
  if (user.role !== "admin" && !(await getMemberProjectIds(user.id)).includes(pid)) return { ok: false, error: "Không có quyền." };
  await datKhachSpam(id, spam, user.id);
  revalidatePath("/khach-dang-cho");
  return { ok: true };
}
