"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole } from "@/lib/scope";

// ════════════════════════════════════════════════════════════════════════════
// KHO LOẠI (08/11/2026 — chủ chọn "nút Chuyển kho loại, chọn tay từng khách, có lý do").
// Người đang giữ khách (gọi hoặc chăm) + QL/admin của job được chuyển vào / đưa ra. Mỗi lần ghi
// nhật ký. Luật ẩn ở lib/khach-an.ts; tự ra khỏi kho ở lib/kho-loai.ts + lib/mot-sdt.ts.
// ════════════════════════════════════════════════════════════════════════════

type KetQua = { ok: true } | { ok: false; error: string };

async function layQuyen(leadId: number) {
  const user = await requireUser();
  const lead = await db.query.leads.findFirst({
    where: eq(leads.id, Number(leadId)),
    columns: { id: true, projectId: true, assignedTo: true, resaleUserId: true, khoLoaiLuc: true, gopVao: true },
  });
  if (!lead || lead.gopVao) return { loi: "Không thấy khách." as const };
  const vt = await getProjectRole(user, lead.projectId);
  const duoc =
    user.role === "admin" ||
    vt === "project_admin" ||
    vt === "ql" ||
    lead.assignedTo === user.id ||
    lead.resaleUserId === user.id;
  if (!duoc) return { loi: "Chỉ người đang giữ khách hoặc quản lý được đổi kho loại." as const };
  return { user, lead };
}

export async function chuyenKhoLoai(leadId: number, lyDoVao: string): Promise<KetQua> {
  const q = await layQuyen(leadId);
  if ("loi" in q) return { ok: false, error: q.loi! };
  const lyDo = (lyDoVao ?? "").trim().slice(0, 300);
  if (!lyDo) return { ok: false, error: "Chọn hoặc ghi lý do." };
  if (q.lead.khoLoaiLuc) return { ok: true };
  await db.transaction(async (tx) => {
    await tx
      .update(leads)
      .set({ khoLoaiLuc: new Date(), khoLoaiLyDo: lyDo, khoLoaiBoi: q.user.id, updatedAt: new Date() })
      .where(eq(leads.id, q.lead.id));
    await tx.insert(leadActivities).values({
      leadId: q.lead.id,
      userId: q.user.id,
      type: "note",
      content: `Chuyển vào kho loại — ${lyDo}`,
    });
  });
  revalidatePath(`/lead/${q.lead.id}`);
  revalidatePath("/my");
  return { ok: true };
}

export async function raKhoLoai(leadId: number): Promise<KetQua> {
  const q = await layQuyen(leadId);
  if ("loi" in q) return { ok: false, error: q.loi! };
  if (!q.lead.khoLoaiLuc) return { ok: true };
  await db.transaction(async (tx) => {
    await tx
      .update(leads)
      .set({ khoLoaiLuc: null, khoLoaiLyDo: null, khoLoaiBoi: null, updatedAt: new Date() })
      .where(eq(leads.id, q.lead.id));
    await tx.insert(leadActivities).values({
      leadId: q.lead.id,
      userId: q.user.id,
      type: "note",
      content: "Đưa ra khỏi kho loại (khôi phục làm việc).",
    });
  });
  revalidatePath(`/lead/${q.lead.id}`);
  revalidatePath("/my");
  return { ok: true };
}
