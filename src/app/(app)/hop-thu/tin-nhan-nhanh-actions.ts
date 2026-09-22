"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { tinNhanNhanh } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole, QUAN_LY_JOB, vaiTroDat } from "@/lib/scope";
import { NOI_DUNG_TOI_DA, TIEU_DE_TOI_DA } from "@/lib/tin-nhan-nhanh";

type KetQua = { ok: true } | { ok: false; error: string };

/**
 * Lưu một tin nhắn nhanh cho JOB (ai trong job cũng thêm được — đây là công cụ làm
 * việc hằng ngày của người trả lời tin, không phải quyền quản lý). `id` có = sửa.
 */
export async function luuTinNhanNhanh(input: {
  id?: number | null;
  projectId: number;
  tieuDe: string;
  noiDung: string;
}): Promise<KetQua> {
  const user = await requireUser();
  const vaiTro = await getProjectRole(user, input.projectId);
  if (!vaiTro) return { ok: false, error: "Bạn không thuộc job này." };

  const tieuDe = input.tieuDe.trim().slice(0, TIEU_DE_TOI_DA);
  const noiDung = input.noiDung.trim().slice(0, NOI_DUNG_TOI_DA);
  if (!tieuDe) return { ok: false, error: "Nhập tiêu đề ngắn để tìm lại cho nhanh." };
  if (!noiDung) return { ok: false, error: "Nhập nội dung tin nhắn." };

  if (input.id) {
    const cu = await db.query.tinNhanNhanh.findFirst({
      where: eq(tinNhanNhanh.id, input.id),
    });
    if (!cu || cu.projectId !== input.projectId) {
      return { ok: false, error: "Không thấy tin nhắn nhanh này." };
    }
    // Sửa: người tạo hoặc quản lý job. Người khác sửa được thì câu mẫu của cả đội
    // bị đổi sau lưng, không ai biết ai đổi.
    const laQuanLy = vaiTroDat(vaiTro, QUAN_LY_JOB);
    if (cu.nguoiTao !== user.id && !laQuanLy) {
      return { ok: false, error: "Chỉ người tạo hoặc quản lý mới sửa được." };
    }
    await db
      .update(tinNhanNhanh)
      .set({ tieuDe, noiDung, updatedAt: new Date() })
      .where(eq(tinNhanNhanh.id, input.id));
  } else {
    await db.insert(tinNhanNhanh).values({
      projectId: input.projectId,
      tieuDe,
      noiDung,
      nguoiTao: user.id,
    });
  }
  revalidatePath("/hop-thu");
  return { ok: true };
}

export async function xoaTinNhanNhanh(id: number): Promise<KetQua> {
  const user = await requireUser();
  const cu = await db.query.tinNhanNhanh.findFirst({
    where: eq(tinNhanNhanh.id, id),
  });
  if (!cu) return { ok: false, error: "Không thấy tin nhắn nhanh này." };
  const vaiTro = await getProjectRole(user, cu.projectId);
  if (!vaiTro) return { ok: false, error: "Bạn không thuộc job này." };
  const laQuanLy = vaiTroDat(vaiTro, QUAN_LY_JOB);
  if (cu.nguoiTao !== user.id && !laQuanLy) {
    return { ok: false, error: "Chỉ người tạo hoặc quản lý mới xoá được." };
  }
  await db.delete(tinNhanNhanh).where(eq(tinNhanNhanh.id, id));
  revalidatePath("/hop-thu");
  return { ok: true };
}

/**
 * Đếm lượt dùng — để câu hay dùng tự nổi lên đầu. Gọi kiểu "bắn rồi quên": đếm sai
 * một lượt không đáng để chặn người bán đang trả lời khách, nên nuốt lỗi.
 */
export async function demLuotDung(id: number): Promise<void> {
  try {
    const user = await requireUser();
    const cu = await db.query.tinNhanNhanh.findFirst({
      where: eq(tinNhanNhanh.id, id),
      columns: { id: true, projectId: true },
    });
    if (!cu) return;
    if (!(await getProjectRole(user, cu.projectId))) return;
    await db
      .update(tinNhanNhanh)
      .set({ soLanDung: sql`${tinNhanNhanh.soLanDung} + 1` })
      .where(eq(tinNhanNhanh.id, id));
  } catch {
    // không sao — chỉ là số thứ tự gợi ý
  }
}
