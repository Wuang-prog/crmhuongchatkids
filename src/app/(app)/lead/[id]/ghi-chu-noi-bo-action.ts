"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, shippingOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import { blockedWholesale } from "@/lib/wholesale";
import { xemToanBoDon } from "@/lib/pham-vi-don";
import { layCauHinhNhanh } from "@/lib/nhanh-cred";
import { docDonNhanhTheoId, ghiChuNoiBoNhanh } from "@/lib/nhanh";

// ════════════════════════════════════════════════════════════════════════════
// GHI CHÚ NỘI BỘ VÀO ĐƠN NHANH (02/11/2026 — chủ chọn "Ghi vào đơn Nhanh"). Ô dưới "Ghi chú nhanh" ở
// khung Xử lý lead. NỐI THÊM một dòng "nội dung (Tên · dd/mm hh:mm)" vào ghi chú nội bộ đang có trên
// Nhanh — đọc bản mới nhất từ Nhanh ngay trước khi ghi, không đè mất ghi chú của kho / nhãn [Khách nội].
// Quyền: người lên đơn, người đang giữ khách, hoặc admin / QL — cùng job. Kho không dùng màn này.
// ════════════════════════════════════════════════════════════════════════════

export async function ghiChuNoiBoDon(input: { leadId: number; orderId: number; noiDung: string }): Promise<{ ok: true } | { ok: false; loi: string }> {
  const user = await requireUser();
  const noiDung = (input.noiDung ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!noiDung) return { ok: false, loi: "Nhập nội dung ghi chú." };
  if (user.role === "kho") return { ok: false, loi: "Kho ghi chú trực tiếp trên Nhanh." };

  const don = await db.query.shippingOrders.findFirst({ where: eq(shippingOrders.id, Math.trunc(Number(input.orderId))) });
  if (!don || !don.nhanhOrderId || don.isMock) return { ok: false, loi: "Khách chưa có đơn Nhanh thật." };
  const lead = await db.query.leads.findFirst({ where: eq(leads.id, don.leadId) });
  if (!lead || lead.id !== Number(input.leadId)) return { ok: false, loi: "Đơn không thuộc khách này." };
  if (blockedWholesale(user, lead)) return { ok: false, loi: "Khách sỉ — chỉ admin thao tác." };
  if (user.role !== "admin") {
    const memberIds = await getMemberProjectIds(user.id);
    if (!memberIds.includes(lead.projectId)) return { ok: false, loi: "Bạn không thuộc job của khách này." };
  }
  if (!xemToanBoDon(user) && don.createdBy !== user.id && lead.assignedTo !== user.id) {
    return { ok: false, loi: "Chỉ người lên đơn, người giữ khách hoặc QL / admin mới ghi được." };
  }

  const cred = await layCauHinhNhanh(lead.projectId);
  if (!cred) return { ok: false, loi: "Job này chưa cắm tài khoản Nhanh.vn." };
  const truoc = await docDonNhanhTheoId(don.nhanhOrderId, cred);
  if (!truoc) return { ok: false, loi: "Không đọc được đơn trên Nhanh — thử lại sau một phút." };
  const cu = String((((truoc.raw as Record<string, unknown>).info ?? {}) as Record<string, unknown>).privateDescription ?? "").trim();
  const luc = new Date(Date.now() + 7 * 3600_000).toISOString();
  const dong = `${noiDung} (${user.displayName} · ${luc.slice(8, 10)}/${luc.slice(5, 7)} ${luc.slice(11, 16)})`;
  const moi = cu ? `${cu}\n${dong}` : dong;
  if (moi.length > 2000) return { ok: false, loi: "Ghi chú nội bộ trên Nhanh đã quá dài — sửa trực tiếp trên Nhanh." };

  const kq = await ghiChuNoiBoNhanh(don.nhanhOrderId, moi, cred);
  await db.insert(leadActivities).values({
    leadId: lead.id,
    userId: user.id,
    type: "note",
    content: kq.ok
      ? `Ghi chú nội bộ đơn Nhanh ${don.nhanhOrderId}: ${noiDung}`
      : `Ghi chú nội bộ đơn Nhanh ${don.nhanhOrderId} CHƯA vào Nhanh (${kq.loi}): ${noiDung}`,
  });
  revalidatePath(`/lead/${lead.id}`);
  return kq.ok ? { ok: true } : { ok: false, loi: kq.loi };
}
