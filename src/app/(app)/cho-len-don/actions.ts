"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import { boQuaChoLenDon, docMotChoLenDon } from "@/lib/cho-len-don";

/** "Khách không mua" (04/12/2026): lượt chờ này không tính là chậm lên đơn. Người phụ trách, quản lý job, hoặc đội page khi chưa rõ ai. */
export async function khachKhongMua(id: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!Number.isInteger(id)) return { ok: false, error: "Dữ liệu không hợp lệ." };
  const x = await docMotChoLenDon(id);
  if (!x) return { ok: false, error: "Không tìm thấy." };
  if (user.role !== "admin" && !(await getMemberProjectIds(user.id)).includes(x.projectId)) return { ok: false, error: "Không có quyền." };
  const duoc =
    user.role === "admin" ||
    user.role === "ql" ||
    x.nguoiUid === user.id ||
    (x.nguoiUid == null && (user.role === "cskh" || user.role === "sale_page" || user.role === "resale"));
  if (!duoc) return { ok: false, error: "Khách này do người khác phụ trách." };
  if (!(await boQuaChoLenDon(id, user.id))) return { ok: false, error: "Lượt này đã được xử lý." };
  revalidatePath("/cho-len-don");
  return { ok: true };
}
