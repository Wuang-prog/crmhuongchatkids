"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit, leadActivities, leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { normPhone } from "@/lib/nhanh-sync-utils";
import { isValidVnPhone } from "@/lib/lead-quality";
import { deleteLeads } from "@/app/(app)/leads/delete-actions";
import { coDauVetTien } from "@/lib/khach-an-db";

// ════════════════════════════════════════════════════════════════════════════
// ADMIN SỬA / XÓA THÔNG TIN KHÁCH (01/10/2026 — chủ: "quyền admin chỉnh sửa và xóa thông tin
// khách hàng trong phần thông tin khách hàng"). CHỈ admin hệ thống; mọi lần đổi ghi nhật ký
// khách + admin_audit (ảnh chụp trước/sau).
//
// XÓA (chủ chọn "ẩn khách, giữ đơn & doanh thu"):
//   · khách CHƯA có dấu vết tiền → xóa hẳn (leads/delete-actions.ts, luật cũ);
//   · khách ĐÃ có đơn / tái mua / chốt / gửi Meta → ẨN (`an_luc`): biến khỏi mọi danh sách
//     làm việc (lib/khach-an.ts), đơn + COD + doanh thu + báo cáo giữ nguyên; khôi phục được.
// ════════════════════════════════════════════════════════════════════════════

type KetQua = { ok: true; daXoaHan?: boolean } | { ok: false; loi: string };

async function chiAdmin() {
  const u = await requireUser();
  return u.role === "admin" ? u : null;
}

export async function suaThongTinKhach(input: {
  leadId: number;
  name: string;
  phone: string;
  address: string;
  note: string;
}): Promise<KetQua> {
  const a = await chiAdmin();
  if (!a) return { ok: false, loi: "Chỉ admin được sửa thông tin khách." };
  const lead = await db.query.leads.findFirst({ where: eq(leads.id, Number(input.leadId)) });
  if (!lead) return { ok: false, loi: "Không thấy khách." };

  const name = input.name.trim().slice(0, 120);
  if (!name) return { ok: false, loi: "Tên khách không được để trống." };
  const phone = normPhone(input.phone);
  if (!isValidVnPhone(phone)) return { ok: false, loi: "Số điện thoại không hợp lệ (10 số, đầu 0)." };
  const address = input.address.trim().slice(0, 500) || null;
  const note = input.note.trim().slice(0, 2000) || null;

  const doi: string[] = [];
  if (name !== lead.name) doi.push(`Tên: ${lead.name} → ${name}`);
  if (phone !== lead.phone) doi.push(`SĐT: ${lead.phone} → ${phone}`);
  if ((address ?? "") !== (lead.address ?? "")) doi.push(`Địa chỉ: ${lead.address ?? "(trống)"} → ${address ?? "(trống)"}`);
  if ((note ?? "") !== (lead.note ?? "")) doi.push("Ghi chú khách");
  if (!doi.length) return { ok: true };

  // Trùng SĐT với khách khác trong job → báo, không chặn (một người có thể có 2 hồ sơ cũ).
  let canhBao = "";
  if (phone !== lead.phone) {
    const trung = await db
      .select({ id: leads.id })
      .from(leads)
      .where(and(eq(leads.projectId, lead.projectId), eq(leads.phone, phone), ne(leads.id, lead.id)))
      .limit(1);
    if (trung.length) canhBao = ` (lưu ý: SĐT này đã có ở khách #${trung[0].id})`;
  }

  await db.transaction(async (tx) => {
    await tx.update(leads).set({ name, phone, address, note }).where(eq(leads.id, lead.id));
    await tx.insert(leadActivities).values({
      leadId: lead.id,
      userId: a.id,
      type: "note",
      content: `Admin sửa thông tin khách — ${doi.join(" · ")}${canhBao}`,
    });
    await tx.insert(adminAudit).values({
      actorUserId: a.id,
      action: "sua_khach",
      targetType: "lead",
      targetId: lead.id,
      detail: {
        truoc: { name: lead.name, phone: lead.phone, address: lead.address, note: lead.note },
        sau: { name, phone, address, note },
      },
    });
  });
  revalidatePath(`/khach-hang/${lead.id}`);
  revalidatePath(`/lead/${lead.id}`);
  revalidatePath("/khach-hang");
  return { ok: true };
}

export async function xoaKhach(input: { leadId: number; lyDo: string }): Promise<KetQua> {
  const a = await chiAdmin();
  if (!a) return { ok: false, loi: "Chỉ admin được xóa khách." };
  const lead = await db.query.leads.findFirst({ where: eq(leads.id, Number(input.leadId)) });
  if (!lead) return { ok: false, loi: "Không thấy khách." };
  const lyDo = input.lyDo.trim().slice(0, 300);

  if (!(await coDauVetTien(lead.id))) {
    const r = await deleteLeads({ leadIds: [lead.id] });
    if (!r.ok) return { ok: false, loi: r.error };
    revalidatePath("/khach-hang");
    return { ok: true, daXoaHan: true };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(leads)
      .set({ anLuc: new Date(), anBoi: a.id, anLyDo: lyDo || null })
      .where(eq(leads.id, lead.id));
    await tx.insert(leadActivities).values({
      leadId: lead.id,
      userId: a.id,
      type: "note",
      content: `Admin ẩn khách (đã có đơn — giữ đơn & doanh thu)${lyDo ? ` — ${lyDo}` : ""}`,
    });
    await tx.insert(adminAudit).values({
      actorUserId: a.id,
      action: "an_khach",
      targetType: "lead",
      targetId: lead.id,
      detail: { name: lead.name, phone: lead.phone, status: lead.status, lyDo },
    });
  });
  revalidatePath("/khach-hang");
  revalidatePath(`/khach-hang/${lead.id}`);
  return { ok: true, daXoaHan: false };
}

export async function khoiPhucKhach(leadId: number): Promise<KetQua> {
  const a = await chiAdmin();
  if (!a) return { ok: false, loi: "Chỉ admin được khôi phục khách." };
  const lead = await db.query.leads.findFirst({ where: eq(leads.id, Number(leadId)) });
  if (!lead) return { ok: false, loi: "Không thấy khách." };
  await db.transaction(async (tx) => {
    await tx.update(leads).set({ anLuc: null, anBoi: null, anLyDo: null }).where(eq(leads.id, lead.id));
    await tx.insert(leadActivities).values({ leadId: lead.id, userId: a.id, type: "note", content: "Admin khôi phục khách (hiện lại)" });
    await tx.insert(adminAudit).values({ actorUserId: a.id, action: "khoi_phuc_khach", targetType: "lead", targetId: lead.id, detail: { name: lead.name } });
  });
  revalidatePath("/khach-hang");
  revalidatePath(`/khach-hang/${lead.id}`);
  return { ok: true };
}
